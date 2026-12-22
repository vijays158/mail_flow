import api from './api';

const clean = (params) => Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v !== undefined && v !== null));

export async function getCampaigns(params = {}) {
  const { data } = await api.get('/campaigns', { params: clean(params) });
  return { campaigns: data.data.campaigns, meta: data.meta };
}

export async function getCampaign(id) {
  const { data } = await api.get(`/campaigns/${id}`);
  return data.data.campaign;
}

export async function createCampaign(campaign) {
  const { data } = await api.post('/campaigns', campaign);
  return data.data.campaign;
}

export async function updateCampaign(id, campaign) {
  const { data } = await api.put(`/campaigns/${id}`, campaign);
  return data.data.campaign;
}

export async function deleteCampaign(id) {
  await api.delete(`/campaigns/${id}`);
}

export async function previewAudience(audience) {
  const { data } = await api.post('/campaigns/audience/preview', audience);
  return data.data; // { eligible, excludedUnsubscribed, sample }
}

export async function sendCampaign(id) {
  const { data } = await api.post(`/campaigns/${id}/send`);
  return data.data.campaign;
}

// scheduledAt: a Date or ISO string. The server stores it in UTC; the UI shows local time.
export async function scheduleCampaign(id, scheduledAt) {
  const { data } = await api.post(`/campaigns/${id}/schedule`, { scheduledAt: new Date(scheduledAt).toISOString() });
  return data.data; // { campaign, recipients }
}

export async function cancelCampaign(id) {
  const { data } = await api.post(`/campaigns/${id}/cancel`);
  return data.data.campaign;
}

// Kept here for the campaign page; the implementation lives in emailLog.service.js.
export { getEmailLogs } from './emailLog.service';
