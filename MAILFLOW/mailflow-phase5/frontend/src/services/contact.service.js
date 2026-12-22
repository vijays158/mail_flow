import api from './api';

// GET /contacts with { page, limit, search, tag, status }. Empty filters are not sent.
export async function getContacts(params = {}) {
  const query = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v !== undefined && v !== null));
  const { data } = await api.get('/contacts', { params: query });
  return { contacts: data.data.contacts, meta: data.meta };
}

export async function getContactTags() {
  const { data } = await api.get('/contacts/tags');
  return data.data.tags;
}

export async function createContact(contact) {
  const { data } = await api.post('/contacts', contact);
  return data.data.contact;
}

export async function updateContact(id, contact) {
  const { data } = await api.put(`/contacts/${id}`, contact);
  return data.data.contact;
}

export async function deleteContact(id) {
  await api.delete(`/contacts/${id}`);
}

export async function unsubscribeContact(id) {
  const { data } = await api.patch(`/contacts/${id}/unsubscribe`);
  return data.data.contact;
}

export async function resubscribeContact(id) {
  const { data } = await api.patch(`/contacts/${id}/resubscribe`);
  return data.data.contact;
}

// Sends the file as multipart/form-data in a field named "file".
export async function importContactsCsv(file) {
  const form = new FormData();
  form.append('file', file);
  const { data } = await api.post('/contacts/import', form, { timeout: 60000 });
  return data.data.report;
}
