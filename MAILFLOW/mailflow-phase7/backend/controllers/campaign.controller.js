import { matchedData } from 'express-validator';
import { Campaign } from '../models/Campaign.js';
import { Template } from '../models/Template.js';
import { Contact } from '../models/Contact.js';
import { EmailLog } from '../models/EmailLog.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { escapeRegex } from '../utils/escapeRegex.js';
import { getPagination, buildMeta } from '../utils/pagination.js';
import { summarizeAudience } from '../services/audience.service.js';
import { startCampaign, processCampaignInBackground, checkSendable } from '../services/campaignSender.service.js';

// Cancelled campaigns can be edited again; saving turns them back into a draft.
const EDITABLE = ['draft', 'cancelled'];
const DELETABLE = ['draft', 'cancelled'];

async function findOwnedCampaign(req) {
  const campaign = await Campaign.findOne({ _id: req.params.id, userId: req.user._id });
  if (!campaign) throw ApiError.notFound('Campaign not found');
  return campaign;
}

// The template and contacts referenced by a campaign must belong to the same user.
async function checkReferences(userId, { templateId, audienceType, contactIds = [] }) {
  if (!(await Template.exists({ _id: templateId, userId }))) {
    throw ApiError.badRequest('Validation failed', [{ field: 'templateId', message: 'Template not found' }]);
  }
  if (audienceType === 'contacts') {
    const owned = await Contact.countDocuments({ _id: { $in: contactIds }, userId });
    if (owned !== new Set(contactIds.map(String)).size) {
      throw ApiError.badRequest('Validation failed', [{ field: 'contactIds', message: 'Some selected contacts were not found' }]);
    }
  }
}

// Only keep the fields that matter for the chosen audience type.
function audienceFields({ audienceType, tags = [], contactIds = [] }) {
  return {
    audienceType,
    tags: audienceType === 'tags' ? tags : [],
    contactIds: audienceType === 'contacts' ? [...new Set(contactIds.map(String))] : [],
  };
}

async function withTemplateNames(campaigns) {
  const ids = [...new Set(campaigns.map((c) => c.templateId?.toString()).filter(Boolean))];
  const templates = await Template.find({ _id: { $in: ids } }).select('name');
  const names = new Map(templates.map((t) => [t._id.toString(), t]));
  return campaigns.map((c) => c.toPublicJSON(names.get(c.templateId?.toString())));
}

// GET /api/campaigns?status=draft&search=fest&page=1&limit=20
export async function listCampaigns(req, res) {
  const q = matchedData(req, { locations: ['query'] });
  const pagination = getPagination(q);
  const filter = { userId: req.user._id };
  if (q.status) filter.status = q.status;
  if (q.search) filter.name = new RegExp(escapeRegex(q.search), 'i');

  const [campaigns, total] = await Promise.all([
    Campaign.find(filter).sort({ createdAt: -1, _id: -1 }).skip(pagination.skip).limit(pagination.limit),
    Campaign.countDocuments(filter),
  ]);
  return sendSuccess(res, { data: { campaigns: await withTemplateNames(campaigns) }, meta: buildMeta(pagination, total) });
}

// GET /api/campaigns/:id
export async function getCampaign(req, res) {
  const campaign = await findOwnedCampaign(req);
  const [json] = await withTemplateNames([campaign]);
  return sendSuccess(res, { data: { campaign: json } });
}

// POST /api/campaigns  -> always created as a draft
export async function createCampaign(req, res) {
  await checkReferences(req.user._id, req.body);
  const campaign = await Campaign.create({
    userId: req.user._id,
    name: req.body.name,
    templateId: req.body.templateId,
    ...audienceFields(req.body),
    status: 'draft',
  });
  const [json] = await withTemplateNames([campaign]);
  return sendSuccess(res, { statusCode: 201, message: 'Draft saved', data: { campaign: json } });
}

// PUT /api/campaigns/:id  -> only drafts can be edited
export async function updateCampaign(req, res) {
  const campaign = await findOwnedCampaign(req);
  if (!EDITABLE.includes(campaign.status)) throw ApiError.conflict(`A ${campaign.status} campaign can no longer be edited`);
  await checkReferences(req.user._id, req.body);

  Object.assign(campaign, { name: req.body.name, templateId: req.body.templateId, ...audienceFields(req.body) });
  if (campaign.status === 'cancelled') Object.assign(campaign, { status: 'draft', scheduledAt: null });
  await campaign.save();
  const [json] = await withTemplateNames([campaign]);
  return sendSuccess(res, { message: 'Draft saved', data: { campaign: json } });
}

// DELETE /api/campaigns/:id  -> drafts and cancelled campaigns only (sent ones keep their history)
export async function deleteCampaign(req, res) {
  const campaign = await findOwnedCampaign(req);
  if (!DELETABLE.includes(campaign.status)) throw ApiError.conflict(`A ${campaign.status} campaign cannot be deleted`);
  await Promise.all([campaign.deleteOne(), EmailLog.deleteMany({ campaignId: campaign._id })]);
  return sendSuccess(res, { message: 'Campaign deleted' });
}

// POST /api/campaigns/audience/preview  { audienceType, tags, contactIds }
// -> how many subscribed contacts would receive it, and how many unsubscribed are excluded
export async function previewAudience(req, res) {
  const summary = await summarizeAudience(req.user._id, audienceFields(req.body));
  return sendSuccess(res, { data: summary });
}

// POST /api/campaigns/:id/send
// Responds 202 Accepted as soon as sending has started; emails go out in the background.
export async function sendCampaign(req, res) {
  const campaign = await startCampaign(req.params.id, req.user._id, { allowedStatuses: ['draft'] });
  processCampaignInBackground(campaign._id);
  const [json] = await withTemplateNames([campaign]);
  return sendSuccess(res, {
    statusCode: 202,
    message: `Sending to ${campaign.totalRecipients} recipient${campaign.totalRecipients === 1 ? '' : 's'}`,
    data: { campaign: json },
  });
}

// POST /api/campaigns/:id/schedule  { scheduledAt: "2026-12-24T09:00:00.000Z" }
// Draft -> scheduled, or changes the time of an already scheduled campaign.
// The scheduler (services/scheduler.service.js) sends it when the time comes.
export async function scheduleCampaign(req, res) {
  const campaign = await findOwnedCampaign(req);
  if (!['draft', 'scheduled'].includes(campaign.status)) {
    throw ApiError.conflict(`A ${campaign.status} campaign cannot be scheduled`);
  }
  // Fail now rather than at send time if it couldn't be sent anyway (checked again when it's due).
  const { recipients } = await checkSendable(campaign);

  const scheduledAt = new Date(req.body.scheduledAt);
  // Atomic: only succeeds if the scheduler hasn't started sending it in the meantime.
  const updated = await Campaign.findOneAndUpdate(
    { _id: campaign._id, userId: req.user._id, status: { $in: ['draft', 'scheduled'] } },
    { $set: { status: 'scheduled', scheduledAt, lastError: null } },
    { new: true }
  );
  if (!updated) throw ApiError.conflict('This campaign has already started sending');
  const [json] = await withTemplateNames([updated]);
  return sendSuccess(res, {
    message: `Scheduled for ${recipients.length} recipient${recipients.length === 1 ? '' : 's'}`,
    data: { campaign: json, recipients: recipients.length },
  });
}

// POST /api/campaigns/:id/cancel  -> scheduled -> cancelled (nothing is sent)
export async function cancelCampaign(req, res) {
  const campaign = await findOwnedCampaign(req);
  // Atomic: if the scheduler claimed it a moment ago, this matches nothing and we say so.
  const updated = await Campaign.findOneAndUpdate(
    { _id: campaign._id, userId: req.user._id, status: 'scheduled' },
    { $set: { status: 'cancelled' } },
    { new: true }
  );
  if (!updated) {
    const current = await Campaign.findById(campaign._id).select('status');
    throw ApiError.conflict(
      current?.status === 'sending' || current?.status === 'completed'
        ? 'Too late to cancel: this campaign has already started sending'
        : `Only scheduled campaigns can be cancelled (this one is ${current?.status})`
    );
  }
  const [json] = await withTemplateNames([updated]);
  return sendSuccess(res, { message: 'Schedule cancelled. Nothing was sent.', data: { campaign: json } });
}
