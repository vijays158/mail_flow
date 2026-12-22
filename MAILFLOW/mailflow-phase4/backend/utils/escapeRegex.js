// Escapes characters that have special meaning in a regular expression, so a search
// for "a+b" or "(" matches that literal text instead of breaking the query or
// letting users run expensive patterns (ReDoS).
export function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
