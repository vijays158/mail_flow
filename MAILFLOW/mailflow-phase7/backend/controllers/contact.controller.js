import { checkEmailDomain } from '../services/emailDomain.service.js';
import { matchedData } from 'express-validator';
import { Contact } from '../models/Contact.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { escapeRegex } from '../utils/escapeRegex.js';
import { getPagination, buildMeta } from '../utils/pagination.js';
import { importContactsFromCsv } from '../services/contactImport.service.js';

// Every query below includes `userId: req.user._id`. That one condition is what keeps
// users' data separate: another user's contact id simply "does not exist" for you (404).

// Finds one of the current user's contacts or throws 404.
async function findOwnedContact(req) {
  const contact = await Contact.findOne({ _id: req.params.id, userId: req.user._id });
  if (!contact) throw ApiError.notFound('Contact not found');
  return contact;
}

// GET /api/contacts?page=1&limit=20&search=priya&tag=volunteers&status=subscribed
export async function listContacts(req, res) {
  // matchedData returns the validated + sanitized query values.
  const q = matchedData(req, { locations: ['query'] });
  const pagination = getPagination(q);

  const filter = { userId: req.user._id };
  if (q.search) {
    const pattern = new RegExp(escapeRegex(q.search), 'i');
    filter.$or = [{ name: pattern }, { email: pattern }];
  }
  if (q.tag) filter.tags = q.tag;
  if (q.status === 'subscribed') filter.isUnsubscribed = false;
  if (q.status === 'unsubscribed') filter.isUnsubscribed = true;

  const [contacts, total] = await Promise.all([
    Contact.find(filter).sort({ createdAt: -1, _id: -1 }).skip(pagination.skip).limit(pagination.limit),
    Contact.countDocuments(filter),
  ]);

  return sendSuccess(res, {
    data: { contacts: contacts.map((c) => c.toPublicJSON()) },
    meta: buildMeta(pagination, total),
  });
}

// GET /api/contacts/tags  -> all distinct tags of the user, with how many contacts have each
export async function listTags(req, res) {
  const tags = await Contact.aggregate([
    { $match: { userId: req.user._id } },
    { $unwind: '$tags' },
    { $group: { _id: '$tags', count: { $sum: 1 } } },
    { $sort: { _id: 1 } },
  ]);
  return sendSuccess(res, { data: { tags: tags.map((t) => ({ name: t._id, count: t.count })) } });
}

// GET /api/contacts/:id
export async function getContact(req, res) {
  const contact = await findOwnedContact(req);
  return sendSuccess(res, { data: { contact: contact.toPublicJSON() } });
}

// POST /api/contacts  { name, email, tags? }
// Rejects addresses whose domain can't receive email (see services/emailDomain.service.js).
async function assertDeliverableDomain(email) {
  const check = await checkEmailDomain(email);
  if (!check.ok) throw ApiError.badRequest(check.reason, [{ field: 'email', message: check.reason }]);
}

export async function createContact(req, res) {
  const { name, email, tags = [] } = req.body;

  if (await Contact.exists({ userId: req.user._id, email })) {
    throw ApiError.conflict('A contact with this email already exists');
  }
  await assertDeliverableDomain(email);
  const contact = await Contact.create({ userId: req.user._id, name, email, tags });

  return sendSuccess(res, { statusCode: 201, message: 'Contact added', data: { contact: contact.toPublicJSON() } });
}

// PUT /api/contacts/:id  { name, email, tags?, isUnsubscribed? }
export async function updateContact(req, res) {
  const contact = await findOwnedContact(req);
  const { name, email, tags, isUnsubscribed } = req.body;

  if (email !== contact.email && (await Contact.exists({ userId: req.user._id, email, _id: { $ne: contact._id } }))) {
    throw ApiError.conflict('A contact with this email already exists');
  }
  if (email !== contact.email) await assertDeliverableDomain(email);

  contact.name = name;
  contact.email = email;
  if (tags !== undefined) contact.tags = tags;
  if (isUnsubscribed !== undefined) setSubscription(contact, isUnsubscribed);
  await contact.save();

  return sendSuccess(res, { message: 'Contact updated', data: { contact: contact.toPublicJSON() } });
}

// DELETE /api/contacts/:id
export async function deleteContact(req, res) {
  const result = await Contact.deleteOne({ _id: req.params.id, userId: req.user._id });
  if (result.deletedCount === 0) throw ApiError.notFound('Contact not found');
  return sendSuccess(res, { message: 'Contact deleted' });
}

// PATCH /api/contacts/:id/unsubscribe  -> campaigns will skip this contact
export async function unsubscribeContact(req, res) {
  const contact = await findOwnedContact(req);
  setSubscription(contact, true);
  await contact.save();
  return sendSuccess(res, { message: 'Contact unsubscribed', data: { contact: contact.toPublicJSON() } });
}

// PATCH /api/contacts/:id/resubscribe
export async function resubscribeContact(req, res) {
  const contact = await findOwnedContact(req);
  setSubscription(contact, false);
  await contact.save();
  return sendSuccess(res, { message: 'Contact resubscribed', data: { contact: contact.toPublicJSON() } });
}

// POST /api/contacts/import  (multipart/form-data, field "file")
export async function importContacts(req, res) {
  if (!req.file) throw ApiError.badRequest('Please choose a CSV file to upload');
  const report = await importContactsFromCsv(req.user._id, req.file.buffer);

  const message = `Imported ${report.imported} of ${report.totalRows} rows`;
  return sendSuccess(res, { message, data: { report } });
}

function setSubscription(contact, unsubscribed) {
  if (contact.isUnsubscribed === unsubscribed) return;
  contact.isUnsubscribed = unsubscribed;
  contact.unsubscribedAt = unsubscribed ? new Date() : null;
}
