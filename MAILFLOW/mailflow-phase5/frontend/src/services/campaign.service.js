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

export async function getEmailLogs(params = {}) {
  const { data } = await api.get('/email-logs', { params: clean(params) });
  return { logs: data.data.logs, meta: data.meta };
}
