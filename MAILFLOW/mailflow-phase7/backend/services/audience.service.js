import { Contact } from '../models/Contact.js';

// Builds the MongoDB filter for a campaign's recipients.
// Unsubscribed contacts are ALWAYS excluded here, in one place, so no code path can
// accidentally email someone who unsubscribed.
export function buildAudienceFilter(userId, { audienceType, tags = [], contactIds = [] }) {
  const filter = { userId, isUnsubscribed: false };
  if (audienceType === 'tags') filter.tags = { $in: tags };
  if (audienceType === 'contacts') filter._id = { $in: contactIds };
  return filter;
}

// Numbers shown in the campaign builder before sending.
export async function summarizeAudience(userId, audience) {
  const eligibleFilter = buildAudienceFilter(userId, audience);
  const { isUnsubscribed, ...matchingFilter } = eligibleFilter; // same audience, any subscription status

  const [eligible, matching, sample] = await Promise.all([
    Contact.countDocuments(eligibleFilter),
    Contact.countDocuments(matchingFilter),
    Contact.find(eligibleFilter).sort({ name: 1 }).limit(5).select('name email'),
  ]);

  return {
    eligible,
    excludedUnsubscribed: matching - eligible,
    sample: sample.map((c) => ({ id: c._id.toString(), name: c.name, email: c.email })),
  };
}

export function hasAudienceSelection({ audienceType, tags = [], contactIds = [] }) {
  if (audienceType === 'tags') return tags.length > 0;
  if (audienceType === 'contacts') return contactIds.length > 0;
  return true;
}
