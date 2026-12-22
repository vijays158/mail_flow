// NoSQL injection protection.
// An attacker could send { "email": { "$gt": "" } } to turn a value into a MongoDB
// query operator. This middleware removes any object key that starts with "$" or
// contains "." from req.body and req.params before controllers see them.
// (Query-string values are validated per route, and are converted to plain strings there.)
function clean(value) {
  if (Array.isArray(value)) return value.map(clean);
  if (value && typeof value === 'object') {
    const result = {};
    for (const [key, val] of Object.entries(value)) {
      if (key.startsWith('$') || key.includes('.')) continue;
      result[key] = clean(val);
    }
    return result;
  }
  return value;
}

export function sanitizeRequest(req, res, next) {
  if (req.body && typeof req.body === 'object') req.body = clean(req.body);
  if (req.params) req.params = clean(req.params);
  next();
}
