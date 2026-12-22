# Phase 6: Email integration, delivery logs, opens and unsubscribe

Phase 5 already sends real emails through Nodemailer (with Ethereal), with retries and one log per recipient. Phase 6 adds what happens **after** sending: a delivery logs page for all campaigns, open tracking, a working unsubscribe link in every email, and tests for SMTP failures.

## 1. Files

**Backend: new**

| File | Purpose |
| ---- | ------- |
| `utils/emailLinks.js` | Creates and checks signed tokens (HMAC-SHA256) for the tracking image and unsubscribe links, and builds the URLs |
| `services/tracking.service.js` | `recordOpen`, `getUnsubscribeInfo`, `unsubscribeByLog`, all using conditional atomic updates |
| `controllers/public.controller.js` | Tracking GIF, unsubscribe info, unsubscribe action |
| `routes/public.routes.js` | `/api/public/*`, the routes that need no login |
| `tests/tracking.test.js` | 15 tests: tokens, email contents, opens, unsubscribe, SMTP failures, logs across campaigns |

**Backend: changed**

| File | Change |
| ---- | ------ |
| `services/campaignSender.service.js` | Each email gets its own unsubscribe link, tracking image and `List-Unsubscribe` headers |
| `services/templateRenderer.js` | Layout supports an unsubscribe link and a tracking image; the plain-text version gets an unsubscribe line |
| `controllers/emailLog.controller.js` | Search by name or email; new `/summary` counts per status; campaign names are scoped to the user |
| `models/Campaign.js` | `unsubscribedCount` |
| `models/EmailLog.js` | `unsubscribedAt`, plus documentation of what "opened" really means |
| `config/env.js`, `.env.example` | `API_PUBLIC_URL`, `APP_PUBLIC_URL` |
| `middleware/rateLimiters.js` | `publicLinkLimiter` (30 per 15 minutes per IP) for the unsubscribe endpoints |
| `controllers/template.controller.js` | Template preview shows the same footer as real emails |

**Frontend**

| File | Purpose |
| ---- | ------- |
| `pages/DeliveryLogsPage.jsx` (new) | `/app/logs`: every email across campaigns, status tabs with live counts, search, campaign filter, pagination |
| `pages/UnsubscribePage.jsx` (new) | `/unsubscribe/:token`: public confirmation page for recipients |
| `services/emailLog.service.js`, `services/unsubscribe.service.js` (new) | API calls |
| `utils/emailStatus.js` (new) | Labels and the explanation of each status |
| `pages/CampaignDetailPage.jsx` | Opened and Unsubscribed stats, open rate, Opened column, Refresh button, link to delivery logs |
| `components/campaigns/EmailLogStatusBadge.jsx` | A tooltip explains each status |
| `App.jsx`, `layouts/DashboardLayout.jsx` | New routes and a "Delivery logs" sidebar item |

## 2. Features

- **Delivery logs page**: every email from every campaign, with tabs (All / Sent / Opened / Failed / Pending) whose counts come from MongoDB, search by recipient name or email, a filter by campaign (shareable as `?campaignId=`), and pagination. It shows the sent time, opened time, SMTP error, number of attempts, the Ethereal "View" link, and whether the person unsubscribed through that email.
- **Open tracking**: a 1x1 transparent GIF in each email. The first load marks the log `opened` with `openedAt` and adds 1 to `campaign.openedCount`. Later loads change nothing.
- **Unsubscribe link** in every email footer and in the plain-text version. It goes to a confirmation page. After confirming, the contact is marked unsubscribed and is excluded from all future campaigns.
- **One-click unsubscribe headers** (`List-Unsubscribe`, `List-Unsubscribe-Post`, RFC 8058), so email clients like Gmail can show their own Unsubscribe button.
- **Per-campaign stats**: accepted, failed, pending, opened (with the open rate of accepted emails) and unsubscribed.

## 3. How it works

### Signed links

```
token = <emailLogId> . base64url( HMAC-SHA256( key, "<purpose>:<emailLogId>" ) )
key   = HMAC-SHA256( JWT_SECRET, "mailflow-email-links" )
```

- Recipients have no account, so the token itself proves the link is genuine.
- Changing even one character of the id breaks the signature, so nobody can unsubscribe someone else or fake opens by editing a URL.
- The purpose (`open` or `unsubscribe`) is part of the signature, so a tracking token can't be reused to unsubscribe.
- Signatures are compared with `crypto.timingSafeEqual`.
- URLs contain no email address and no SMTP details.

### Open tracking

```
email HTML: <img src="{API_PUBLIC_URL}/api/public/open/{token}.gif" width="1" height="1">
   │ the recipient's email client loads the image
   ▼
GET /api/public/open/:token.gif
   verify token → EmailLog.findOneAndUpdate({ _id, status: 'sent' }, { status: 'opened', openedAt: now })
                   └─ matched?  → Campaign.$inc openedCount
                   └─ no match (already opened / failed / bad token) → nothing changes
   always respond: 42-byte GIF, Cache-Control: no-store, Cross-Origin-Resource-Policy: cross-origin
```

- The `status: 'sent'` condition makes the update **atomic**: two image loads at the same moment can't both count. A failed email can never become "opened".
- The response is the image even for a bad token, so the email never shows a broken image and the response doesn't reveal whether a token was valid.
- Helmet sets `Cross-Origin-Resource-Policy: same-origin` by default. That would block the image inside webmail such as Ethereal, so this route overrides it.

### Unsubscribe

```
footer link → {APP_PUBLIC_URL}/unsubscribe/{token}     (React page)
   GET  /api/public/unsubscribe/:token   → { email: "pr***@example.com", senderName, isUnsubscribed }   (changes nothing)
   [Unsubscribe] button
   POST /api/public/unsubscribe/:token   → Contact.findOneAndUpdate({ isUnsubscribed: false } → true, unsubscribedAt)
                                            if changed: EmailLog.unsubscribedAt, Campaign.$inc unsubscribedCount
```

- **A GET never unsubscribes.** Corporate email scanners open every link in an email automatically. If a GET unsubscribed, people would be removed without clicking anything.
- The same POST endpoint handles the email client's one-click button (`List-Unsubscribe=One-Click` form body).
- Clicking again returns "already unsubscribed" and counts nothing twice.
- The email address is masked on the page in case the email was forwarded.
- The Phase 5 sender already re-checks `isUnsubscribed` before each batch, so even a campaign that is mid-send stops emailing someone who just unsubscribed.

### Sent, delivered and opened

| What we know | How | Limits |
| ------------ | --- | ------ |
| Accepted by SMTP (**Sent**) | Nodemailer resolved with a message id | Not proof of inbox delivery. Ethereal never delivers. |
| Delivered to inbox | **Not measured.** It would need bounce or DSN processing or a provider webhook (SendGrid, SES) | Not available with plain SMTP and Ethereal |
| **Opened** | Tracking image loaded | Clients that block images are missed. Apple Mail Privacy Protection and Gmail's image proxy may load it without a human. |

The UI states these limits next to the numbers.

## 4. APIs

| Method | Path | Auth | Notes |
| ------ | ---- | ---- | ----- |
| GET  | `/api/email-logs?campaignId&status&search&page&limit` | yes | Across all campaigns; search matches name or email |
| GET  | `/api/email-logs/summary?campaignId&search` | yes | `{ counts: { pending, sent, failed, opened }, total }` |
| GET  | `/api/email-logs/:id` | yes | 404 for another user's log |
| GET  | `/api/public/open/:token.gif` | no | Always `200 image/gif` |
| GET  | `/api/public/unsubscribe/:token` | no | `404` for an invalid token or a deleted contact |
| POST | `/api/public/unsubscribe/:token` | no | `{ alreadyUnsubscribed }`; rate limited to 30 per 15 minutes per IP |

## 5. Testing

Automated (`cd backend && npm test`): **106 tests in 8 files, all passing**. The 15 new tests cover:

- **Tokens:** valid, tampered, wrong purpose.
- **Email contents:** each email has its own unsubscribe link, tracking image, both headers and the plain-text line, with no SMTP details.
- **Opens:** a GIF with the right headers; only the first open counts, even when four loads happen at once; bad tokens change nothing; a failed email can't become opened.
- **Unsubscribe:** a GET changes nothing; a POST unsubscribes; repeated clicks don't double count; one-click from the email header works; the next campaign skips the contact; forged tokens and an open token used to unsubscribe return 404; a deleted contact returns 404.
- **SMTP failures:**
  - An authentication error (535) fails every email with 1 attempt each and the campaign becomes `failed`.
  - `ECONNREFUSED` is retried and ends at 3 attempts, then the email is failed.
  - No credentials appear in errors.
- **Logs:** results across campaigns, search by name, summary counts with and without filters, isolation between users, and login required.

Browser check (headless Chrome against the real API, with a local SMTP catcher instead of Ethereal):

- I sent a campaign to 8 contacts and pulled Priya's real email from the SMTP catcher. It had a personal tracking URL and unsubscribe URL plus `List-Unsubscribe-Post`.
- Loading the image counted 1 open; loading it again did not count a second one.
- The unsubscribe page opened in a logged-out browser, showed `pr***@example.com`, and unsubscribed her. Reloading showed "already unsubscribed", and a tampered link showed "Link not valid".
- A second campaign went to 7 people and **not** to Priya.
- The Delivery logs page showed 15 emails with counts All 15, Sent 13, Opened 2, Failed 0. Search, the campaign filter, "Clear filters", the link from the campaign page and the mobile layout all worked.

### Manual test on your machine

1. Send a campaign to a few contacts.
2. On the campaign page, click **View on Ethereal** for one recipient. Ethereal shows the email, your browser loads the tracking image from `localhost:5000`, and the open is recorded. Press **Refresh**: Opened becomes 1 and that row shows **Opened** with a time.
3. In the Ethereal message, click **Unsubscribe**. A MailFlow page opens on `localhost:5173`. Click Unsubscribe and you see "You're unsubscribed". On Contacts, that person is now Unsubscribed. The next campaign skips them.
4. Open **Delivery logs** in the sidebar, then try the tabs, search and campaign filter.

## 6. Known limitations / remaining bugs

- **Opens are approximate** (see the table above). They can't be made exact over SMTP; this is how every email platform works.
- **Delivery to the inbox is not tracked.** That needs bounce handling or a provider webhook, which is out of scope with Ethereal.
- If you open the email on **another device** (for example your phone), `localhost` links won't work there. Set `API_PUBLIC_URL` and `APP_PUBLIC_URL` to public URLs when deployed.
- The campaign filter on the Delivery logs page lists the 100 most recent campaigns. Older ones can still be opened through the link on their campaign page.
- Delivery logs refresh when you press Refresh (or automatically while a campaign is sending). There is no live push.
- Viewing the email yourself on Ethereal counts as an open. That's expected for a test inbox.
- Rate limits use in-memory counters and reset when the server restarts. A shared store such as Redis is needed for several servers.

## 7. Interview questions

1. **How do you track email opens, and how reliable is it?** A unique 1x1 image per email; the first request marks the log opened. It's unreliable in both directions: blocked images are missed, and privacy proxies preload images. So it's a trend metric, not proof.
2. **Why is the open update conditional on `status: 'sent'`?** It makes the update atomic and idempotent. Concurrent loads can't double count, and a failed email can't be marked opened.
3. **Why does the unsubscribe link need a confirmation step?** Link scanners send GET requests automatically. State changes belong in POST, which matches HTTP semantics and RFC 8058.
4. **How do you stop someone from unsubscribing other people?** HMAC-signed tokens with the purpose included, compared in constant time, plus rate limiting. There are no guessable ids or plain email addresses in URLs.
5. **What is `List-Unsubscribe-Post`?** An RFC 8058 header that lets mail clients show their own one-click unsubscribe button, which sends a POST. Gmail and Yahoo require it for bulk senders.
6. **What's the difference between "sent", "delivered" and "opened"?** Sent means the SMTP server accepted the email. Delivered means it reached the mailbox, which needs DSN, bounce or webhook data. Opened means the tracking image loaded.
7. **Why did the tracking image need a special header?** Helmet's default `Cross-Origin-Resource-Policy: same-origin` makes browsers refuse to show the image on another site, such as a webmail page.
8. **Why did the summary count come back as 0 for a campaign filter at first?** `aggregate()` doesn't apply Mongoose schema casting, so a string `campaignId` never matched an ObjectId. The fix was to cast explicitly. A test now covers it.
9. **Why keep `recipientEmail` and `recipientName` on the log?** So history stays accurate after the contact is edited or deleted.
10. **How would you scale this?** Move sending to a queue (BullMQ or SQS), record opens through a lightweight endpoint or event stream, use a Redis rate limiter, and use provider webhooks for real delivery and bounce data.
