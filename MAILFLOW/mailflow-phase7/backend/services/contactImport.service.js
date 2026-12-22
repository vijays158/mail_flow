import { checkEmailDomains } from './emailDomain.service.js';
import { parse } from 'csv-parse/sync';
import isEmail from 'validator/lib/isEmail.js';
import { Contact } from '../models/Contact.js';
import { normalizeTags } from '../utils/tags.js';
import { ApiError } from '../utils/ApiError.js';

export const MAX_IMPORT_ROWS = 5000;
const MAX_REPORTED = 100; // cap the detailed lists in the response

// Imports contacts from a CSV file buffer for one user.
//
// Expected header row (case-insensitive, any column order): name, email, tags (optional)
// Tags inside one cell are separated by ";" or "|" (commas would clash with the CSV format
// unless the cell is quoted).
//
// Every row ends up in exactly one bucket:
//   imported   - saved
//   duplicates - email already in this file or already one of the user's contacts (skipped)
//   invalid    - missing name/email, bad email format, bad tags (skipped, with the reason)
export async function importContactsFromCsv(userId, buffer) {
  const rows = parseCsv(buffer);

  const report = { totalRows: rows.length, imported: 0, duplicates: [], invalid: [] };
  const candidates = [];
  const seenInFile = new Set();

  rows.forEach((row, index) => {
    const line = index + 2; // +1 for the header row, +1 because spreadsheets count from 1
    const name = (row.name || '').trim();
    const email = (row.email || '').trim().toLowerCase();

    if (!name && !email) return report.invalid.push({ row: line, email: '', reason: 'Empty row' });
    if (!email) return report.invalid.push({ row: line, email: '', reason: 'Email is missing' });
    if (!name) return report.invalid.push({ row: line, email, reason: 'Name is missing' });
    if (name.length > 100) return report.invalid.push({ row: line, email, reason: 'Name is longer than 100 characters' });
    if (email.length > 254 || !isEmail(email)) return report.invalid.push({ row: line, email, reason: 'Invalid email address' });

    let tags;
    try {
      tags = normalizeTags(row.tags);
    } catch (err) {
      return report.invalid.push({ row: line, email, reason: err.message });
    }

    if (seenInFile.has(email)) {
      return report.duplicates.push({ row: line, email, reason: 'Appears earlier in this file' });
    }
    seenInFile.add(email);
    candidates.push({ line, doc: { userId, name, email, tags } });
  });

  // DNS check: drop addresses whose domain can't receive email (each domain looked up once).
  const domainChecks = await checkEmailDomains(candidates.map((c) => c.doc.email));
  for (let i = candidates.length - 1; i >= 0; i -= 1) {
    const check = domainChecks.get(candidates[i].doc.email);
    if (!check.ok) {
      report.invalid.push({ row: candidates[i].line, email: candidates[i].doc.email, reason: check.reason });
      candidates.splice(i, 1);
    }
  }
  report.invalid.sort((a, b) => a.row - b.row);

  // One query to find which of these emails the user already has.
  const existing = await Contact.find(
    { userId, email: { $in: candidates.map((c) => c.doc.email) } },
    { email: 1 }
  ).lean();
  const existingEmails = new Set(existing.map((c) => c.email));

  const toInsert = [];
  for (const c of candidates) {
    if (existingEmails.has(c.doc.email)) {
      report.duplicates.push({ row: c.line, email: c.doc.email, reason: 'Already in your contacts' });
    } else {
      toInsert.push(c);
    }
  }

  if (toInsert.length > 0) {
    try {
      // ordered: false keeps inserting the other rows if one fails.
      const inserted = await Contact.insertMany(
        toInsert.map((c) => c.doc),
        { ordered: false }
      );
      report.imported = inserted.length;
    } catch (err) {
      // A contact with the same email was created between our check and the insert
      // (e.g. two imports at once). The unique index rejected it; report it as a duplicate.
      if (err.code !== 11000 && !err.writeErrors) throw err;
      report.imported = err.insertedDocs?.length ?? err.result?.insertedCount ?? 0;
      for (const writeError of err.writeErrors || []) {
        const c = toInsert[writeError.index];
        if (c) report.duplicates.push({ row: c.line, email: c.doc.email, reason: 'Already in your contacts' });
      }
    }
  }

  report.duplicates.sort((a, b) => a.row - b.row);
  return {
    totalRows: report.totalRows,
    imported: report.imported,
    duplicateCount: report.duplicates.length,
    invalidCount: report.invalid.length,
    duplicates: report.duplicates.slice(0, MAX_REPORTED),
    invalid: report.invalid.slice(0, MAX_REPORTED),
  };
}

function parseCsv(buffer) {
  let rows;
  try {
    rows = parse(buffer, {
      bom: true, // Excel adds an invisible byte-order mark at the start of UTF-8 files
      columns: (header) => header.map((h) => h.trim().toLowerCase()),
      skip_empty_lines: true,
      trim: true,
      relax_column_count: true, // tolerate rows with missing trailing cells
      to: MAX_IMPORT_ROWS + 1, // stop reading early if the file is too large
    });
  } catch (err) {
    throw ApiError.badRequest(`Could not read the CSV file: ${err.message}`);
  }

  if (rows.length === 0) throw ApiError.badRequest('The CSV file has no data rows');
  const columns = Object.keys(rows[0]);
  if (!columns.includes('email') || !columns.includes('name')) {
    throw ApiError.badRequest('The CSV header must include "name" and "email" columns');
  }
  if (rows.length > MAX_IMPORT_ROWS) {
    throw ApiError.badRequest(`A CSV import can contain at most ${MAX_IMPORT_ROWS} contacts`);
  }
  return rows;
}
