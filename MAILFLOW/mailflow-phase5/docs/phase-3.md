# Phase 3: Contact management

## 1. How it works

```
ContactsPage (search box, tag + status filters, table, pagination)
   │  useApiData(() => getContacts({ page, limit, search, tag, status }))
   ▼
GET /api/contacts?page=2&limit=20&search=priya&tag=volunteers&status=subscribed
   requireAuth → listContactRules (express-validator) → listContacts
      filter = { userId: req.user._id, $or: [name ~ /priya/i, email ~ /priya/i], tags: 'volunteers', isUnsubscribed: false }
      Contact.find(filter).sort(newest).skip(20).limit(20)  +  Contact.countDocuments(filter)   (run in parallel)
   ▼
{ success, data: { contacts: [...] }, meta: { page: 2, limit: 20, total: 134, totalPages: 7 } }
```

**CSV import:**
```
ImportContactsModal → FormData("file") → POST /api/contacts/import
   requireAuth → multer (memory, 1 MB, .csv only) → importContacts → contactImport.service
      1. csv-parse: header row → objects, strips Excel's BOM, trims cells, max 5,000 rows
      2. check each row: name and email present, email valid, tags valid → else "invalid" with row number + reason
      3. same email earlier in the file → "duplicate"
      4. ONE query: which of these emails does the user already have? → "duplicate"
      5. insertMany(the rest, { ordered: false })
   ▼
report: { totalRows, imported, duplicateCount, invalidCount, duplicates: [{row, email, reason}], invalid: [...] }
```

## 2. Why these decisions

| Decision | Why |
|---|---|
| **`userId` in every query** | This is how data isolation works. `findOne({ _id, userId })` means another user's contact id returns 404, exactly as if it did not exist, so the API does not even reveal that the id is real. |
| **404, not 403, for other users' contacts** | 403 would confirm the contact exists. 404 leaks nothing. |
| **Compound unique index `{ userId, email }`** | One email per user, but two different users can both have `priya@example.com`. The database enforces it even if two requests race; the friendly `exists()` check just gives a nicer 409 message first. |
| **Emails and tags stored lowercase** | `Priya@X.com` and `priya@x.com` are the same person; "Volunteers" and "volunteers" are the same group. |
| **Indexes `{ userId, createdAt }` and `{ userId, tags }`** | The two most common queries (newest-first list, filter by tag) use an index instead of scanning every contact. |
| **Skip/limit pagination with `countDocuments`** | Simple to understand and gives "page X of Y". Fine for thousands of contacts; for millions, cursor-based pagination would be faster. |
| **Search uses an escaped, case-insensitive regex** | `escapeRegex` turns user input like `.*(` into literal text, so a search can't break the query or run an expensive pattern (ReDoS). |
| **`matchedData(req)` for query values** | In Express 5, `req.query` is re-read from the URL each time, so sanitized values (trimmed, converted to numbers) must be taken from express-validator's `matchedData`. |
| **Unsubscribe is a flag, not a delete** | The contact's history stays, and Phase 5/6 will simply skip `isUnsubscribed: true` contacts. `unsubscribedAt` records when. Resubscribe is available because unsubscribing by mistake must be reversible. |
| **CSV kept in memory, never written to disk** | Nothing to clean up, and no uploaded file ever lands on the server's filesystem. The 1 MB limit keeps memory use small. |
| **File check by extension and MIME type** | Windows/Excel often sends CSV as `application/vnd.ms-excel`, so MIME type alone is unreliable. Content is then validated row by row anyway. |
| **Import report instead of all-or-nothing** | A 500-row file with 3 bad rows still imports 497, and the user sees exactly which rows were skipped and why (row numbers match the spreadsheet). |
| **One `find` + one `insertMany` for the whole file** | A 5,000-row file costs 2 database round-trips instead of 10,000. `ordered: false` keeps going if one row hits the unique index. |
| **`useApiData` hook** | One reusable way to load data: keeps old rows visible while reloading (no flicker), ignores out-of-date responses (search-as-you-type), exposes `reload()`. Later pages reuse it. |
| **Debounced search (350 ms)** | The API is called when the user pauses typing, not on every keystroke. |
| **Native `<dialog>` for modals** | `showModal()` gives backdrop, Escape-to-close and focus trapping without a library. |

## 3. Files

### Backend
| File | Purpose |
|---|---|
| `models/Contact.js` | Schema, indexes, `toPublicJSON`. |
| `controllers/contact.controller.js` | list (search/filter/paginate), tags, get, create, update, delete, unsubscribe, resubscribe, import. |
| `routes/contact.routes.js` | All routes behind `requireAuth`. `/tags` and `/import` are declared before `/:id`. |
| `validators/contact.validators.js`, `validators/common.validators.js` | Body/query rules; reusable `:id` (ObjectId) and pagination rules. |
| `services/contactImport.service.js` | CSV parsing, row validation, duplicate detection, bulk insert, report. |
| `middleware/upload.js` | multer config for CSV uploads. |
| `middleware/errorHandler.js` | Now also turns multer errors into 400/413. |
| `utils/tags.js`, `utils/escapeRegex.js`, `utils/pagination.js` | Helpers. |
| `tests/contacts.test.js` | 24 tests. |

New dependencies: `multer` (file uploads), `csv-parse` (CSV parsing), `validator` (email check for CSV rows; already used inside express-validator).

### Frontend
| File | Purpose |
|---|---|
| `pages/ContactsPage.jsx` | Table, search, filters, pagination, loading skeleton, empty/no-results/error states, row actions. |
| `components/contacts/ContactFormModal.jsx` | Add and edit form (React Hook Form + TagInput). |
| `components/contacts/ImportContactsModal.jsx` | Drag-and-drop or browse, client-side checks, sample CSV download, import report. |
| `components/ui/Modal.jsx`, `ConfirmDialog.jsx`, `Select.jsx`, `Pagination.jsx`, `EmptyState.jsx`, `PageHeader.jsx`, `Tag.jsx`, `TagInput.jsx` | Reusable UI pieces for all later pages. |
| `hooks/useApiData.js`, `hooks/useDebounce.js` | Data loading and debouncing. |
| `services/contact.service.js` | API calls. |
| `utils/format.js` | Date, file size and plural formatting. |
| `layouts/DashboardLayout.jsx`, `App.jsx` | Contacts added to the sidebar and routes. |

## 4. How to test

**Automated:** `npm test` → 48 tests (24 new) including: valid contact, invalid email, missing name, tag limits, duplicate in any letter case (API and database index), same email allowed for different users, pagination, search, regex characters, tag/status filters, query validation, update, duplicate on update, unsubscribe/resubscribe, delete, malformed id, **another user gets 404 on every operation**, no-login 401, CSV import with every kind of bad row, missing columns, empty file, non-CSV file, file over 1 MB, malformed CSV.

**In the browser** (http://localhost:5173/app/contacts):
1. Empty state shows **Add contact** and **Import CSV**.
2. Add a contact. Submit empty first to see validation. Add tags with Enter or comma.
3. Add the same email again in capitals. You see "A contact with this email already exists".
4. Click **Import CSV → Download a sample CSV**, add a few rows (including a bad email and a duplicate), and import it. Check the report.
5. Search by part of a name or email; filter by a tag; filter by status.
6. Unsubscribe someone (person-minus icon), then filter by **Unsubscribed**.
7. Edit a contact (pencil). Delete one (bin) and confirm.
8. With more than 20 contacts, use the page arrows.

**Postman:** log in first (Postman keeps the cookie). For import, use Body → form-data, key `file` with type **File**.

**Data isolation by hand:** register a second account in a private window. Its contact list is empty, and `GET /api/contacts/<id of the first user's contact>` returns 404.

Verified in this phase: all 48 tests pass, lint and build are clean, and a headless Chrome run of browser steps 1-8 passed.

## 5. Known gaps

- No bulk actions (select many → delete/tag) yet.
- No CSV export.
- Unsubscribing is done by you in the app. A public one-click unsubscribe link inside emails is planned with email sending (Phase 6).

## 6. Interview questions

1. How do you guarantee one user can never read or change another user's contacts? Show the exact line.
2. Why return 404 instead of 403 for someone else's contact?
3. Explain the compound unique index `{ userId: 1, email: 1 }`. Why not make `email` unique on its own?
4. Why check for a duplicate in code and also rely on the unique index?
5. How does pagination work? What are `skip` and `limit`, and what is the downside of `skip` on very large collections?
6. Why escape the search text before putting it in a regex? What could happen otherwise?
7. Walk through a CSV import. How do you detect duplicates inside the file and against the database efficiently?
8. Why `insertMany` with `ordered: false`?
9. Why is the uploaded file kept in memory instead of saved to disk? What stops someone uploading a 500 MB file?
10. Why are emails and tags stored in lowercase?
11. Why is "unsubscribe" a flag instead of deleting the contact?
12. What does debouncing do for the search box?
13. What problem does the `ignore` flag in `useApiData` solve when typing quickly in search?
