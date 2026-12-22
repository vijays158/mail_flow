import { MAX_TAGS, MAX_TAG_LENGTH } from '../models/Contact.js';

// Accepts tags as an array (["a", "b"]) or a separated string ("a, b" or "a;b").
// Returns trimmed, lowercase, de-duplicated tags, or throws a message for the validator.
export function normalizeTags(input) {
  if (input === undefined || input === null || input === '') return [];
  const list = Array.isArray(input) ? input : String(input).split(/[,;|]/);

  const tags = [];
  for (const raw of list) {
    if (typeof raw !== 'string') throw new Error('Tags must be text');
    const tag = raw.trim().toLowerCase();
    if (!tag) continue;
    if (tag.length > MAX_TAG_LENGTH) throw new Error(`Each tag must be at most ${MAX_TAG_LENGTH} characters`);
    if (!tags.includes(tag)) tags.push(tag);
  }
  if (tags.length > MAX_TAGS) throw new Error(`A contact can have at most ${MAX_TAGS} tags`);
  return tags;
}
