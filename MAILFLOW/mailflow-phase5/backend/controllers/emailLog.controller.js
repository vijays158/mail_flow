import { matchedData } from 'express-validator';
import { EmailLog } from '../models/EmailLog.js';
import { Campaign } from '../models/Campaign.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { escapeRegex } from '../utils/escapeRegex.js';
import { getPagination, buildMeta } from '../utils/pagination.js';

async function campaignNames(logs) {
  const ids = [...new Set(logs.map((l) => l.campaignId.toString()))];
  const campaigns = await Campaign.find({ _id: { $in: ids } }).select('name');
  return new Map(campaigns.map((c) => [c._id.toString(), c.name]));
}

// GET /api/email-logs?campaignId=&status=failed&search=priya&page=1&limit=20
export async function listEmailLogs(req, res) {
  const q = matchedData(req, { locations: ['query'] });
  const pagination = getPagination(q);

  const filter = { userId: req.user._id };
  if (q.campaignId) filter.campaignId = q.campaignId;
  if (q.status) filter.status = q.status;
  if (q.search) filter.recipientEmail = new RegExp(escapeRegex(q.search), 'i');

  const [logs, total] = await Promise.all([
    EmailLog.find(filter).sort({ createdAt: -1, _id: -1 }).skip(pagination.skip).limit(pagination.limit),
    EmailLog.countDocuments(filter),
  ]);
  const names = await campaignNames(logs);
  return sendSuccess(res, {
    data: { logs: logs.map((l) => l.toPublicJSON(names.get(l.campaignId.toString()))) },
    meta: buildMeta(pagination, total),
  });
}

// GET /api/email-logs/:id
export async function getEmailLog(req, res) {
  const log = await EmailLog.findOne({ _id: req.params.id, userId: req.user._id });
  if (!log) throw ApiError.notFound('Email log not found');
  const names = await campaignNames([log]);
  return sendSuccess(res, { data: { log: log.toPublicJSON(names.get(log.campaignId.toString())) } });
}
