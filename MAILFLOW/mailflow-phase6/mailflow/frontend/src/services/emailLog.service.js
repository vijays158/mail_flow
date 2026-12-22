import api from './api';

const clean = (params) => Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v !== undefined && v !== null));

// Delivery logs across all campaigns (or one, with campaignId).
export async function getEmailLogs(params = {}) {
  const { data } = await api.get('/email-logs', { params: clean(params) });
  return { logs: data.data.logs, meta: data.meta };
}

// { counts: { pending, sent, failed, opened }, total } for the same campaign/search filters.
export async function getEmailLogSummary(params = {}) {
  const { data } = await api.get('/email-logs/summary', { params: clean(params) });
  return data.data;
}
