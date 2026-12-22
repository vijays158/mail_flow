import api from './api';

// Public endpoints used by the unsubscribe page that recipients reach from an email.
export async function getUnsubscribeInfo(token) {
  const { data } = await api.get(`/public/unsubscribe/${encodeURIComponent(token)}`);
  return data.data; // { email (masked), senderName, isUnsubscribed }
}

export async function confirmUnsubscribe(token) {
  const { data } = await api.post(`/public/unsubscribe/${encodeURIComponent(token)}`);
  return data.data; // { alreadyUnsubscribed }
}
