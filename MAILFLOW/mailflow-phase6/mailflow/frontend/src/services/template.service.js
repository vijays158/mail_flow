import api from './api';

export async function getTemplates(search = '') {
  const { data } = await api.get('/templates', { params: search ? { search } : {} });
  return data.data.templates;
}

export async function getTemplate(id) {
  const { data } = await api.get(`/templates/${id}`);
  return data.data.template;
}

export async function createTemplate(template) {
  const { data } = await api.post('/templates', template);
  return data.data.template;
}

export async function updateTemplate(id, template) {
  const { data } = await api.put(`/templates/${id}`, template);
  return data.data.template;
}

export async function deleteTemplate(id) {
  await api.delete(`/templates/${id}`);
}

export async function getPlaceholders() {
  const { data } = await api.get('/templates/placeholders');
  return data.data.placeholders;
}

// Renders a (possibly unsaved) template on the server, exactly as a recipient would get it.
export async function previewTemplate({ subject, body, contactId }) {
  const { data } = await api.post('/templates/preview', { subject, body, contactId: contactId || undefined });
  return data.data; // { preview: { subject, html, text, to, usingSample }, errors: [] }
}
