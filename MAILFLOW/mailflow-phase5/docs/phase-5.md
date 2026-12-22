# Phase 5: Campaigns and sending

> **Scope note.** Your plan had campaigns in Phase 5 and email sending in Phase 6. A "Send" button that does nothing would break the "no non-functional buttons" rule, so the core of sending (Nodemailer, Ethereal, one log per recipient, retries, batching) is built here. **Phase 6** will add the Delivery Logs page, open tracking, an unsubscribe link in emails and more failure tests. **Phase 7** adds scheduling and cancelling.

## 1. How it works

```
Campaign builder (name, template, audience, preview)
   │ Save draft → POST /api/campaigns  (status: draft)
   │ Send now   → confirmation dialog ("8 recipients, 1 unsubscribed skipped") → POST /api/campaigns/:id/send
   ▼
startCampaign()                                             services/campaignSender.service.js
   1. validate: campaign is a draft, template still exists, at least one subscribed recipient
   2. ATOMIC CLAIM: findOneAndUpdate({ _id, status: 'draft' } → { status: 'sending', snapshot of template, totals })
        └─ if another request already claimed it → null → 409 "already being sent"
   3. insertMany one EmailLog per recipient, status 'pending'   (unique index: campaignId + contactId)
   ← 202 Accepted (the browser does not wait for 1,000 emails)

processCampaign()  (background)
   loop:
     take next EMAIL_BATCH_SIZE pending logs
     re-check: still subscribed and not deleted?  no → log 'failed' "Skipped: unsubscribed…"
     render template for this recipient (Phase 4 renderer)
     sendEmail() via Nodemailer           services/email.service.js
        success → log 'sent' + messageId + Ethereal previewUrl, campaign.sentCount += 1
        4xx / network error → wait 1s, 2s… retry (max EMAIL_MAX_RETRIES)
        5xx or out of retries → log 'failed' + reason, campaign.failedCount += 1
     wait EMAIL_BATCH_DELAY_MS              (rate limiting)
   no pending left → campaign 'completed' (or 'failed' if nothing was accepted)

Campaign page polls every 2 s while status is 'sending' → progress bar + per-recipient table.
Server restart while sending → resumeInterruptedCampaigns() at startup continues the pending logs.
```

## 2. Key decisions

| Decision | Why |
|---|---|
| **Atomic status change (`findOneAndUpdate` with `status: 'draft'` in the filter)** | This is the duplicate-execution guard. MongoDB applies a single-document update atomically, so if two requests race (double click, two tabs, two servers), only one matches `status: 'draft'`. The other gets `null` and a 409. A test fires two sends at once and checks that each person gets exactly one email. |
| **Unique index `{ campaignId, contactId }` on EmailLog** | A second safety net in the database: a recipient can never get two logs, and therefore never two emails, for one campaign. |
| **Logs created up front as `pending`** | The list of who should receive the campaign is saved in MongoDB, not held in memory. If the server stops halfway, the remaining `pending` logs are continued on restart, and the ones already `sent` are not repeated. |
| **202 Accepted + background processing** | Sending 1,000 emails at 10 per second takes minutes. The API answers immediately and the page shows live progress instead of a request timing out. |
| **Template snapshot** | The subject and body are copied into the campaign when sending starts, so editing or deleting the template later doesn't change what was sent. |
| **Unsubscribed excluded in one place (`buildAudienceFilter`)** | Every recipient query goes through it, and it always adds `isUnsubscribed: false`. A second check right before each batch catches people who unsubscribe while a campaign is sending. |
| **Batching + delay** | `EMAIL_BATCH_SIZE` emails in parallel, then a pause of `EMAIL_BATCH_DELAY_MS`. This avoids overwhelming the SMTP server and hitting its rate limits. Nodemailer's `pool: true` reuses up to 3 connections. |
| **Controlled retries** | Only temporary errors (SMTP 4xx, timeouts, dropped connections) are retried, with exponential backoff (1 s, 2 s), up to `EMAIL_MAX_RETRIES`. Permanent errors (5xx, such as "no such mailbox") fail immediately, because retrying them would never help. |
| **`completed` vs `failed`** | `completed` means at least one email was accepted, and individual failures appear in the logs. `failed` means none could be sent, which usually points to wrong SMTP settings. |
| **"Sent" = accepted by SMTP** | The UI says "Accepted by SMTP server". Ethereal catches every email and never delivers it, so MailFlow never claims an email reached an inbox. Opens (Phase 6) are a separate signal. |
| **From: "Your name via MailFlow", Reply-To: your email** | Recipients see who sent it, and replies go to the real sender. The actual sending address stays the configured `EMAIL_FROM`. |
| **Ethereal preview URL stored per log, only returned to the owner** | Satisfies "store the preview URL" without exposing links publicly: the logs API is behind login and filtered by `userId`. |
| **Auto-created Ethereal account in development** | With `SMTP_USER` empty, `nodemailer.createTestAccount()` creates one at startup and prints the login. No manual setup is needed to try sending. In production, missing credentials are never auto-replaced. |
| **Only drafts are editable; only drafts and cancelled campaigns are deletable** | Sent campaigns keep their history and logs for analytics. |

## 3. Files

### Backend (new)
| File | Purpose |
|---|---|
| `models/Campaign.js` | Status, audience (`all` / `tags` / `contacts`), snapshot, statistics, indexes. |
| `models/EmailLog.js` | One document per recipient: status, attempts, error, messageId, previewUrl, sentAt, openedAt. |
| `services/email.service.js` | Transporter (pool, Ethereal auto-account), `verifyEmailConnection`, `sendEmail`, error classification. |
| `services/audience.service.js` | Recipient filter (always excludes unsubscribed), audience summary. |
| `services/campaignSender.service.js` | `startCampaign` (validate + atomic claim + logs), `processCampaign` (batches, retries, stats), `resumeInterruptedCampaigns`. |
| `controllers/campaign.controller.js`, `routes/campaign.routes.js`, `validators/campaign.validators.js` | Campaign API. |
| `controllers/emailLog.controller.js`, `routes/emailLog.routes.js`, `validators/emailLog.validators.js` | Email log API. |
| `tests/campaigns.test.js`, `tests/helpers/fakeMailer.js` | 20 tests with a fake SMTP transporter that can simulate 4xx/5xx/timeout errors. |

Changed: `server.js` (SMTP check and resume at startup), `config/env.js` and `.env.example` (SMTP and sending settings), `routes/index.js`.

### Frontend (new)
| File | Purpose |
|---|---|
| `pages/CampaignsPage.jsx` | Table with status tabs, pagination, edit/delete drafts, view others. |
| `pages/CampaignEditorPage.jsx` | Builder: details, audience (all / tag chips / contact picker), live recipient count, email preview for the first recipient, Save draft, Send now with confirmation. |
| `pages/CampaignDetailPage.jsx` | Statistics, progress bar (auto-refresh while sending), per-recipient table with errors and Ethereal links. |
| `components/campaigns/*` | Status badges, contact picker. |
| `services/campaign.service.js` | API calls for campaigns and logs. |

## 4. APIs

| Method | Endpoint | Notes |
|---|---|---|
| GET | `/api/campaigns` | `status`, `search`, `page`, `limit` |
| POST | `/api/campaigns` | Creates a draft |
| POST | `/api/campaigns/audience/preview` | `{ eligible, excludedUnsubscribed, sample }` |
| GET | `/api/campaigns/:id` | |
| PUT | `/api/campaigns/:id` | Drafts only |
| DELETE | `/api/campaigns/:id` | Drafts and cancelled campaigns only |
| POST | `/api/campaigns/:id/send` | `202` started, `400` no recipients or template deleted, `409` already sending/sent |
| GET | `/api/email-logs` | `campaignId`, `status`, `search`, `page`, `limit` |
| GET | `/api/email-logs/:id` | |

## 5. How to test

**Automated:** `npm test` → 91 tests pass (20 new): draft creation and validation, foreign template/contacts rejected, audience counts, edit/delete rules, personalised sending, unsubscribed excluded, tag and contact audiences, no eligible recipients, template deleted, **two simultaneous sends → one 202 and one 409, each person emailed once**, processor run twice, cross-user isolation, permanent failure (no retry), temporary failure (retried, then succeeds), retries exhausted, all failed → campaign failed, unsubscribe during sending, **resume after restart without re-sending**, and log filters.

**In the browser:**
1. You need a template (Phase 4) and a few contacts with tags. Unsubscribe one of them.
2. **Campaigns → Create your first campaign.** Click **Save draft** with an empty form and check the validation messages.
3. Enter a name and choose a template. The preview shows the email for the first recipient.
4. Try each audience: **All** (count excludes the unsubscribed contact), **Contacts with tags** (click tag chips), **Specific contacts** (search and tick).
5. **Save draft**. It appears under **Drafts** in the list.
6. **Send now**. The dialog states the exact number and how many unsubscribed contacts are skipped. Confirm.
7. The campaign page shows **Sending…** with a progress bar, then **Completed**. Each row has **View on Ethereal**. Click one to see the real email.
8. The backend terminal shows `[email] SMTP connection verified`, or the temporary Ethereal login if `SMTP_USER` is empty.
9. Optional failure test: set `SMTP_PASS=wrong` in `backend/.env`, restart, and send a new campaign. It ends as **Failed**, and each row shows the SMTP error.

Verified in this phase: all 91 backend tests pass, frontend lint and build are clean, and a headless Chrome run of browser steps 2-7 passed against a local SMTP test server (Mailpit). The sandbox I build in can't reach `smtp.ethereal.email`, so the **View on Ethereal** links themselves were not tested here. Nodemailer only creates those links for Ethereal messages; the code path is otherwise identical.

## 6. Known gaps (planned)

- Delivery Logs page across all campaigns, open tracking, unsubscribe link in emails: **Phase 6**.
- Schedule for later and cancel a scheduled campaign: **Phase 7**.
- Delivery is "at least once": if the server crashes in the split second after the SMTP server accepted an email but before the log was marked `sent`, that one email could be sent again after restart. Avoiding this completely would need support from the SMTP provider (idempotency keys), which plain SMTP doesn't offer.

## 7. Interview questions

1. How do you prevent a campaign from being sent twice if the user double-clicks or two servers run? Explain the exact MongoDB query.
2. Why is there also a unique index on `{ campaignId, contactId }`?
3. Why does `/send` return 202 instead of waiting for all emails?
4. What happens if the server crashes halfway through a campaign?
5. How are unsubscribed contacts excluded? What if someone unsubscribes while the campaign is sending?
6. Which SMTP errors do you retry, and which don't you retry? Why exponential backoff?
7. Why send in batches with a delay? What does `pool: true` do in Nodemailer?
8. What is the difference between "sent", "delivered" and "opened"? Which can MailFlow actually know?
9. What is Ethereal, and why can't it be used to reach real people?
10. Why copy the template into the campaign (snapshot) when sending starts?
11. Why are only drafts editable?
12. How does the campaign page show live progress?
13. Is your delivery "exactly once" or "at least once"? Explain the remaining edge case.
