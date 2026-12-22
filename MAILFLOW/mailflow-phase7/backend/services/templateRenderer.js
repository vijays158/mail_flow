// Safe email template rendering.
//
// A template is plain text with:
//   - placeholders:      {{name}}, {{firstName}}, {{email}}   (spaces allowed: {{ name }})
//   - light formatting:  **bold**, *italic*, [link text](https://example.com)
//   - paragraphs:        a blank line starts a new paragraph, a single line break is kept
//
// Why not let users write raw HTML, or use a template engine like EJS/Handlebars?
//   - Raw HTML can contain <script>, event handlers or tracking tricks; we'd have to sanitize it perfectly.
//   - Engines like EJS can run JavaScript inside templates ("template injection" -> code execution on our server).
// Instead, EVERYTHING the user typed is HTML-escaped first, and then we generate the few HTML tags we
// allow ourselves. Placeholders are replaced with a plain lookup in an object: no eval, no code runs.
// Contact values (a contact named "<script>") are escaped too.

export const PLACEHOLDERS = {
  name: { description: "Contact's full name", resolve: (c) => c.name },
  firstName: { description: "Contact's first name", resolve: (c) => (c.name || '').trim().split(/\s+/)[0] },
  email: { description: "Contact's email address", resolve: (c) => c.email },
};

export const SUPPORTED_PLACEHOLDERS = Object.keys(PLACEHOLDERS);

// Used when previewing without a real contact.
export const SAMPLE_CONTACT = { name: 'Priya Sharma', email: 'priya@example.com' };

const PLACEHOLDER_PATTERN = /\{\{\s*([^{}]*?)\s*\}\}/g;

// Returns a list of problems with the placeholders in `text` (empty list = valid).
export function findPlaceholderErrors(text) {
  const errors = [];
  const unknown = new Set();

  for (const match of text.matchAll(PLACEHOLDER_PATTERN)) {
    const key = match[1];
    if (!Object.hasOwn(PLACEHOLDERS, key)) unknown.add(match[0]);
  }
  if (unknown.size > 0) {
    errors.push(
      `Unsupported placeholder${unknown.size > 1 ? 's' : ''}: ${[...unknown].join(', ')}. ` +
        `Use ${SUPPORTED_PLACEHOLDERS.map((p) => `{{${p}}}`).join(', ')}.`
    );
  }

  // After removing valid {{...}} pairs, any leftover "{{" or "}}" is a broken placeholder, e.g. "{{name}" or "{name}}".
  const leftover = text.replace(PLACEHOLDER_PATTERN, '');
  if (leftover.includes('{{') || leftover.includes('}}')) {
    errors.push('A placeholder is not closed properly. Write placeholders like {{name}}.');
  }
  return errors;
}

// Lists the placeholders used in the text, e.g. ['name', 'email'].
export function listPlaceholders(text) {
  const used = new Set();
  for (const match of text.matchAll(PLACEHOLDER_PATTERN)) {
    if (Object.hasOwn(PLACEHOLDERS, match[1])) used.add(match[1]);
  }
  return [...used];
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fillPlaceholders(text, contact, encode = (v) => v) {
  return text.replace(PLACEHOLDER_PATTERN, (whole, key) =>
    Object.hasOwn(PLACEHOLDERS, key) ? encode(PLACEHOLDERS[key].resolve(contact) ?? '') : whole
  );
}

// Subject line: plain text. Line breaks are removed because a newline in an email header
// could be used to inject extra headers (e.g. a hidden Bcc).
export function renderSubject(subject, contact) {
  return fillPlaceholders(subject, contact).replace(/[\r\n]+/g, ' ').trim();
}

// *italic* only when the stars hug a word ("*really*"), so maths like 7*7 is left alone.
const ITALIC_PATTERN = /(^|[^*\w])\*(?!\s)([^*\n]+?)(?<!\s)\*(?!\w)/g;
const BOLD_PATTERN = /\*\*(?!\s)([^*\n]+?)(?<!\s)\*\*/g;

// Only http(s) and mailto links are allowed, so "javascript:" links can never be created.
const LINK_PATTERN = /\[([^\]\n]+)\]\(((?:https?:\/\/|mailto:)[^\s)]+)\)/g;

// Body as HTML (inner content, without the surrounding email layout).
export function renderBodyHtml(body, contact) {
  let html = escapeHtml(body.replace(/\r\n?/g, '\n').trim());

  // Formatting, applied to the escaped text.
  html = html
    .replace(LINK_PATTERN, (_, text, url) => `<a href="${url}" style="color:#4f46e5;">${text}</a>`)
    .replace(BOLD_PATTERN, '<strong>$1</strong>')
    .replace(ITALIC_PATTERN, '$1<em>$2</em>');

  // Paragraphs and line breaks.
  html = html
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 16px;">${p.replace(/\n/g, '<br>')}</p>`)
    .join('\n');

  // Placeholders last, with escaped values, so contact data can never inject HTML or formatting.
  return fillPlaceholders(html, contact, escapeHtml);
}

// Plain-text version, sent alongside the HTML (some email clients and spam filters prefer it).
export function renderBodyText(body, contact) {
  const text = body
    .replace(/\r\n?/g, '\n')
    .trim()
    .replace(LINK_PATTERN, '$1 ($2)')
    .replace(BOLD_PATTERN, '$1')
    .replace(ITALIC_PATTERN, '$1$2');
  return fillPlaceholders(text, contact);
}

// Wraps body HTML in a simple, email-client-friendly layout (tables + inline styles,
// because many email clients ignore <style> blocks and modern CSS).
//   footer           - already-escaped HTML shown under the email
//   unsubscribeUrl   - adds an "Unsubscribe" link to the footer
//   trackingPixelUrl - adds a 1x1 invisible image used to detect opens
export function wrapEmailLayout(innerHtml, { footer = '', unsubscribeUrl = '', trackingPixelUrl = '' } = {}) {
  const unsubscribe = unsubscribeUrl
    ? `${footer ? '<br>' : ''}<a href="${escapeHtml(unsubscribeUrl)}" style="color:#64748b;text-decoration:underline;">Unsubscribe</a>`
    : '';
  const footerHtml = footer || unsubscribe
    ? `<p style="max-width:600px;margin:16px auto 0;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.5;color:#64748b;text-align:center;">${footer}${unsubscribe}</p>`
    : '';
  const pixel = trackingPixelUrl
    ? `<img src="${escapeHtml(trackingPixelUrl)}" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0;">`
    : '';
  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f8fafc;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;">
<tr><td style="padding:32px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#0f172a;">
${innerHtml}
</td></tr>
</table>
${footerHtml}
${pixel}
</td></tr>
</table>
</body>
</html>`;
}

// Everything needed to send one personalised email.
export function renderTemplate({ subject, body }, contact, options = {}) {
  let text = renderBodyText(body, contact);
  if (options.footerText || options.unsubscribeUrl) {
    text += '\n\n--\n' + [options.footerText, options.unsubscribeUrl && `Unsubscribe: ${options.unsubscribeUrl}`].filter(Boolean).join('\n');
  }
  return {
    subject: renderSubject(subject, contact),
    html: wrapEmailLayout(renderBodyHtml(body, contact), options),
    text,
  };
}
