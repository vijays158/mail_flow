# Phase 4: Email templates

## 1. How it works

```
TemplateEditorPage
  name / subject / body (React Hook Form)
  "Insert {{name}}" buttons → inserted at the cursor
       │  typing… (debounced 400 ms)
       ▼
POST /api/templates/preview  { subject, body, contactId? }
  → templateRenderer.renderTemplate(template, contact)       ← the SAME function Phase 6 uses to send
  ← { preview: { subject, html, text, to }, errors: ["Unsupported placeholder: {{phone}}…"] }
       │
       ▼
EmailPreview: From / To / Subject + <iframe sandbox="" srcDoc={html}>   (desktop / mobile width)

Save → POST /api/templates  or  PUT /api/templates/:id
  validators: name/subject/body required + lengths + findPlaceholderErrors() → 400 with field errors
  unique name per user (case-insensitive) → 409
```

### The rendering pipeline (`services/templateRenderer.js`)

For the body, in this order:
1. **Escape everything** the user typed: `<` becomes `&lt;` and so on. From here on, no user-written HTML exists.
2. **Formatting** on the escaped text: `**bold**` → `<strong>`, `*italic*` → `<em>`, `[text](https://…)` → `<a>`. Only `http`, `https` and `mailto` links are matched, so `javascript:` links can't be made.
3. **Paragraphs**: a blank line becomes a new `<p>`, and a single line break becomes `<br>`.
4. **Placeholders last**: `{{name}}` is looked up in a fixed object (`PLACEHOLDERS`) and the contact's value is **escaped** before insertion. A contact named `<script>` or `**x**` can't inject HTML or formatting.
5. **Wrap** in an email-friendly layout: tables and inline styles, because many email clients ignore `<style>` tags.

The subject is plain text. Placeholders are filled, and **line breaks are removed**, because a newline in an email header could inject extra headers such as a hidden `Bcc:` (header injection).

A plain-text version is produced too. Emails are sent with both HTML and text parts, which helps spam scores and text-only clients.

## 2. Why these decisions

| Decision | Why |
|---|---|
| **No template engine (EJS, Handlebars, Pug)** | Engines like EJS execute JavaScript inside templates. If users could write templates for them, they could run code on our server (server-side template injection). Our "engine" is one `replace()` with a lookup in a fixed object, so nothing in a template can execute. |
| **`Object.hasOwn(PLACEHOLDERS, key)`** | Prevents `{{constructor}}` or `{{__proto__}}` from reaching built-in JavaScript properties. |
| **No raw HTML from users** | Safely allowing raw HTML means maintaining a perfect sanitizer. Escaping everything and generating a few known tags ourselves is simpler and safe by construction. Light Markdown-style formatting covers what a club newsletter needs. |
| **Unsupported placeholders are rejected on save** | Sending "Hello {{phne}}" to 500 people is worse than an error message. Broken ones like `{{name}` are caught as well. |
| **Server-side live preview** | One source of truth: the preview runs the exact code that will send emails, with no duplicate renderer in the frontend. The 400 ms debounce keeps requests low. |
| **`<iframe sandbox="">`** | Defence in depth. The preview HTML is already safe, but a fully sandboxed iframe also blocks scripts, forms, popups and access to our page and cookies. It also isolates the email's styles from the app's styles. |
| **Preview as a real contact** | Users can check how the email looks for an actual recipient (ownership-checked: you can only pick your own contacts). |
| **Unique name per user, case-insensitive** | Prevents two "Welcome" templates that would be confusing to pick from in campaigns. Implemented with a collation index (`strength: 2` = ignore case). |
| **Template content is not locked when used by campaigns** | Phase 5 will copy the subject and body into the campaign at send time (a snapshot). Editing a template later then never changes what an already-sent campaign contained. |
| **Unsaved-changes warning** | `beforeunload` warns before closing or reloading the tab with unsaved edits. |

## 3. Files

### Backend
| File | Purpose |
|---|---|
| `services/templateRenderer.js` | Placeholders, validation, escaping, formatting, layout, `renderTemplate()`. |
| `models/Template.js` | Schema, case-insensitive unique name index, `placeholders` in JSON. |
| `validators/template.validators.js` | Field rules + placeholder validation. |
| `controllers/template.controller.js` | list/search, get, create, update, delete, placeholders, preview. |
| `routes/template.routes.js` | All behind `requireAuth`. |
| `tests/templateRenderer.test.js` | 14 unit tests: replacement, unsupported/broken placeholders, prototype keys, HTML escaping, header injection, link schemes, formatting. |
| `tests/templates.test.js` | 9 API tests: CRUD, validation, duplicate names, search, preview, isolation, auth. |

No new dependencies.

### Frontend
| File | Purpose |
|---|---|
| `pages/TemplatesPage.jsx` | Card grid, search, edit, duplicate, delete with confirmation, empty/loading/error states. |
| `pages/TemplateEditorPage.jsx` | Create/edit form, insert-placeholder buttons, placeholder warnings, preview-as-contact, unsaved-changes warning. |
| `components/templates/EmailPreview.jsx` | Envelope (from/to/subject) + sandboxed iframe, desktop/mobile width toggle. |
| `services/template.service.js` | API calls. |
| `layouts/DashboardLayout.jsx`, `App.jsx`, `components/Icon.jsx` | Templates nav item, routes, icons. |

## 4. How to test

**Automated:** `npm test` → 71 tests pass (23 new).

**In the browser** (http://localhost:5173/app/templates):
1. Empty state → **Create your first template**. The editor opens with a starter invitation, and the preview on the right shows "Hello Priya Sharma".
2. Type a name. Click in the body and press **{{email}}**. The placeholder is inserted at the cursor and the preview updates.
3. Type `{{phone}}`. A yellow warning appears, and saving shows the error under the body.
4. Remove it. Add `**Date:** 10 Jan` and `[Register](https://example.com)`. They show as bold and as a link in the preview.
5. Type `<script>alert(1)</script>`. It appears as plain text in the preview; nothing runs.
6. Change **Preview as** to one of your contacts. The subject and body show their name.
7. Toggle the phone icon to see the mobile width.
8. **Create template**. Go back to the list. Duplicate it, rename the copy to the original name in capitals, and save. You get "You already have a template with this name".
9. Delete the copy (with confirmation).
10. Edit a template and try to close the tab. The browser asks whether to leave.

**Postman:** `POST /api/templates/preview` with `{ "subject": "Hi {{firstName}}", "body": "Hello {{name}}" }` returns the rendered HTML.

Verified in this phase: all 71 tests pass, lint and build are clean, and a headless Chrome run of browser steps 1-10 passed.

## 5. Known gaps

- No rich-text (WYSIWYG) editor: formatting is Markdown-style by design (see the safety reasons above).
- No images inside emails yet (would need hosting the image files).
- The unsubscribe link in the footer is added in Phase 6, when real sending is built.

## 6. Interview questions

1. How do placeholders get replaced? Why is it safe even if a template contains `{{ process.exit() }}`?
2. What is server-side template injection, and why didn't you use EJS or Handlebars for user templates?
3. Why escape first and format second? What would go wrong in the other order?
4. Why are placeholder values escaped? Give an example of a malicious contact name.
5. Why are line breaks removed from the subject?
6. Why only `http`, `https` and `mailto` links?
7. What does `<iframe sandbox="">` block? If the HTML is already escaped, why sandbox it too?
8. Why does the live preview call the server instead of rendering in React?
9. How do you validate placeholders, and how do you catch `{{name}` (missing brace)?
10. How is "unique template name per user, ignoring case" enforced in MongoDB?
11. Why send both an HTML and a plain-text version of each email?
12. How should editing a template affect a campaign that has already been sent?
