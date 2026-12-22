import { mailingListFooter } from '../utils/emailLinks.js';
import { matchedData } from 'express-validator';
import { Template } from '../models/Template.js';
import { Contact } from '../models/Contact.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { escapeRegex } from '../utils/escapeRegex.js';
import {
  renderTemplate,
  findPlaceholderErrors,
  SAMPLE_CONTACT,
  PLACEHOLDERS,
} from '../services/templateRenderer.js';

const DUPLICATE_NAME = 'You already have a template with this name';

async function findOwnedTemplate(req) {
  const template = await Template.findOne({ _id: req.params.id, userId: req.user._id });
  if (!template) throw ApiError.notFound('Template not found');
  return template;
}

// Same name, ignoring case, among this user's other templates?
function nameTaken(userId, name, exceptId) {
  const filter = { userId, name };
  if (exceptId) filter._id = { $ne: exceptId };
  return Template.exists(filter).collation({ locale: 'en', strength: 2 });
}

// GET /api/templates?search=welcome
export async function listTemplates(req, res) {
  const { search } = matchedData(req, { locations: ['query'] });
  const filter = { userId: req.user._id };
  if (search) {
    const pattern = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ name: pattern }, { subject: pattern }];
  }
  const templates = await Template.find(filter).sort({ updatedAt: -1 });
  return sendSuccess(res, { data: { templates: templates.map((t) => t.toPublicJSON()) } });
}

// GET /api/templates/placeholders  -> what the editor can offer
export function listPlaceholders(req, res) {
  const placeholders = Object.entries(PLACEHOLDERS).map(([key, p]) => ({ key, token: `{{${key}}}`, description: p.description }));
  return sendSuccess(res, { data: { placeholders } });
}

// GET /api/templates/:id
export async function getTemplate(req, res) {
  const template = await findOwnedTemplate(req);
  return sendSuccess(res, { data: { template: template.toPublicJSON() } });
}

// POST /api/templates  { name, subject, body }
export async function createTemplate(req, res) {
  const { name, subject, body } = req.body;
  if (await nameTaken(req.user._id, name)) throw ApiError.conflict(DUPLICATE_NAME);

  const template = await Template.create({ userId: req.user._id, name, subject, body });
  return sendSuccess(res, { statusCode: 201, message: 'Template created', data: { template: template.toPublicJSON() } });
}

// PUT /api/templates/:id  { name, subject, body }
export async function updateTemplate(req, res) {
  const template = await findOwnedTemplate(req);
  const { name, subject, body } = req.body;
  if (await nameTaken(req.user._id, name, template._id)) throw ApiError.conflict(DUPLICATE_NAME);

  Object.assign(template, { name, subject, body });
  await template.save();
  return sendSuccess(res, { message: 'Template saved', data: { template: template.toPublicJSON() } });
}

// DELETE /api/templates/:id
export async function deleteTemplate(req, res) {
  const result = await Template.deleteOne({ _id: req.params.id, userId: req.user._id });
  if (result.deletedCount === 0) throw ApiError.notFound('Template not found');
  return sendSuccess(res, { message: 'Template deleted' });
}

// POST /api/templates/preview  { subject, body, contactId? }
// Renders exactly what a recipient would receive, using the same code that sends emails.
// Used by the editor's live preview, so it accepts unsaved (even unfinished) templates.
export async function previewTemplate(req, res) {
  const { subject = '', body = '', contactId } = req.body;

  let contact = SAMPLE_CONTACT;
  let usingSample = true;
  if (contactId) {
    const found = await Contact.findOne({ _id: contactId, userId: req.user._id });
    if (!found) throw ApiError.notFound('Contact not found');
    contact = { name: found.name, email: found.email };
    usingSample = false;
  }

  const errors = [...findPlaceholderErrors(subject), ...findPlaceholderErrors(body)];
  // Same footer as real campaign emails. The unsubscribe link is a placeholder here:
  // each real email gets its own signed link when it is sent.
  const rendered = renderTemplate({ subject, body }, contact, {
    footer: mailingListFooter(req.user.name),
    unsubscribeUrl: '#unsubscribe-link-is-added-when-sending',
  });

  return sendSuccess(res, {
    data: { preview: { ...rendered, to: contact.email, contact, usingSample }, errors: [...new Set(errors)] },
  });
}
