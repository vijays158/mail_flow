import mongoose from 'mongoose';
import { matchedData } from 'express-validator';
import { EmailLog, EMAIL_LOG_STATUSES } from '../models/EmailLog.js';
import { Campaign } from '../models/Campaign.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { escapeRegex } from '../utils/escapeRegex.js';
import { getPagination, buildMeta } from '../utils/pagination.js';

async function campaignNames(logs, userId) {
  const ids = [...new Set(logs.map((l) => l.campaignId.toString()))];
  const campaigns = await Campaign.find({ _id: { $in: ids }, userId }).select('name');
  return new Map(campaigns.map((c) => [c._id.toString(), c.name]));
}

function buildFilter(req, q, { withStatus = true } = {}) {
  const filter = { userId: req.user._id };
  // Cast explicitly: aggregate() (used by the summary) does not convert strings to ObjectIds.
  if (q.campaignId) filter.campaignId = new mongoose.Types.ObjectId(q.campaignId);
  if (withStatus && q.status) filter.status = q.status;
  if (q.search) {
    const pattern = new RegExp(escapeRegex(q.search), 'i');
    filter.$or = [{ recipientEmail: pattern }, { recipientName: pattern }];
  }
  return filter;
}

// GET /api/email-logs?campaignId=&status=failed&search=priya&page=1&limit=20
// Delivery logs across ALL of the user's campaigns (or one, with campaignId).
export async function listEmailLogs(req, res) {
  const q = matchedData(req, { locations: ['query'] });
  const pagination = getPagination(q);
  const filter = buildFilter(req, q);

  const [logs, total] = await Promise.all([
    EmailLog.find(filter).sort({ createdAt: -1, _id: -1 }).skip(pagination.skip).limit(pagination.limit),
    EmailLog.countDocuments(filter),
  ]);
  const names = await campaignNames(logs, req.user._id);
  return sendSuccess(res, {
    data: { logs: logs.map((l) => l.toPublicJSON(names.get(l.campaignId.toString()))) },
    meta: buildMeta(pagination, total),
  });
}

// GET /api/email-logs/:id
export async function getEmailLog(req, res) {
  const log = await EmailLog.findOne({ _id: req.params.id, userId: req.user._id });
  if (!log) throw ApiError.notFound('Email log not found');
  const names = await campaignNames([log], req.user._id);
  return sendSuccess(res, { data: { log: log.toPublicJSON(names.get(log.campaignId.toString())) } });
}

// GET /api/email-logs/summary?campaignId=&search=
// Number of logs per status for the same filters (ignores the status filter itself),
// used for the counts on the Delivery Logs filter tabs. Counted live from MongoDB.
export async function emailLogSummary(req, res) {
  const q = matchedData(req, { locations: ['query'] });
  const rows = await EmailLog.aggregate([
    { $match: buildFilter(req, q, { withStatus: false }) },
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);
  const counts = Object.fromEntries(EMAIL_LOG_STATUSES.map((s) => [s, 0]));
  for (const row of rows) counts[row._id] = row.count;
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return sendSuccess(res, { data: { counts, total } });
}
