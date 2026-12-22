# Phase 7: Scheduling, plus real emails and address checks

This phase adds campaign scheduling. Ajay also asked how to send real emails and how to tell whether an address is real, so this phase covers those as well.

## 1. Files

**Backend: new**

| File | Purpose |
| ---- | ------- |
| `services/scheduler.service.js` | node-cron worker that starts due campaigns from MongoDB with an atomic claim; `runSchedulerTick`, `startScheduler`, `stopScheduler` |
| `services/emailDomain.service.js` | DNS MX check for email domains, with a cache, a timeout, null-MX detection, a fallback to A records, and a check for broken DNS |
| `tests/scheduling.test.js` | 15 tests |
| `tests/emailDomain.test.js` | 7 tests |

**Backend: changed**

| File | Change |
| ---- | ------ |
| `controllers/campaign.controller.js` | `scheduleCampaign`, `cancelCampaign`; cancelled campaigns are editable, and saving one makes it a draft again |
| `routes/campaign.routes.js`, `validators/campaign.validators.js` | `POST /:id/schedule` (validates the time: 1 minute to 1 year ahead), `POST /:id/cancel` |
| `services/campaignSender.service.js` | `checkSendable()` extracted so "send now", scheduling and the scheduler share one set of checks |
| `controllers/contact.controller.js`, `services/contactImport.service.js` | Domain check on add, on an edit that changes the email, and on import |
| `server.js` | Starts the scheduler after MongoDB connects and stops it on shutdown |
| `config/env.js`, `.env.example` | `SCHEDULER_CRON`, `EMAIL_DOMAIN_CHECK`, Gmail example |
| `vitest.config.js` | `EMAIL_DOMAIN_CHECK=false`, because tests use a fake DNS when they need one |

**Frontend**

| File | Purpose |
| ---- | ------- |
| `components/campaigns/ScheduleModal.jsx` (new) | Date and time picker in local time, showing the time zone, the recipient summary and "in 2 hours" |
| `components/campaigns/NotSentCampaign.jsx` (new) | Campaign page for scheduled and cancelled campaigns: Change time, Cancel schedule, Edit and send again, Delete |
| `utils/datetime.js` (new) | Conversion for `datetime-local` values, a default time, relative time, the time zone |
| `pages/CampaignEditorPage.jsx` | **Schedule** button; editing allowed for cancelled campaigns, with a notice |
| `pages/CampaignDetailPage.jsx` | Uses the new view; once the time has passed, checks every 5 seconds and switches to the live sending view |
| `pages/CampaignsPage.jsx` | Scheduled and Cancelled tabs; shows the scheduled time; edit and delete for cancelled campaigns |
| `services/campaign.service.js` | `scheduleCampaign`, `cancelCampaign` |

## 2. How scheduling works

```
Builder → [Schedule] → pick local time → POST /api/campaigns/:id/schedule { scheduledAt: UTC ISO }
   checks: draft or scheduled, template exists, at least 1 subscribed recipient, time 1 minute to 1 year ahead
   atomic update: { status in [draft, scheduled] } → { status: 'scheduled', scheduledAt }

node-cron, every 15 s (SCHEDULER_CRON)         services/scheduler.service.js
   runSchedulerTick():
     find { status: 'scheduled', scheduledAt <= now }   (index: status + scheduledAt)
     for each: startCampaign(id, { allowedStatuses: ['scheduled'] })
                 └─ atomic claim  findOneAndUpdate({ status: 'scheduled' } → 'sending')
                 └─ got it?   → processCampaignInBackground (Phase 5/6 pipeline)
                 └─ 409       → cancelled or claimed by another server: skip
                 └─ 400       → status 'failed' + lastError ("template no longer exists", ...)
```

The design follows the requirement "do not rely only on in-memory cron timers":

- **The schedule lives in MongoDB.** Cron is only a timer that says "go and check now". If the server restarts, nothing is lost. At startup a tick runs straight away, so campaigns that became due while the server was off are sent then.
- **Only one sender, even with several servers.** The atomic `status: 'scheduled' → 'sending'` claim means exactly one worker wins. This is the same protection as "send now", and the unique `{campaignId, contactId}` index on EmailLog still guards every recipient.
- **Ticks never overlap.** node-cron's `noOverlap` is set, and `runSchedulerTick` returns the run already in progress instead of starting a second one.
- **Cancel and the scheduler can't both win.** Cancel is also a conditional update (`status: 'scheduled' → 'cancelled'`). Whichever reaches MongoDB first wins. The loser gets "Too late to cancel" or skips the campaign.
- **Recipients are worked out at sending time,** so contacts who unsubscribe after scheduling are not emailed.
- **Time zones:** the browser converts the local time from `datetime-local` to UTC. The server stores UTC, and the UI shows local time plus the zone name.
- **Accuracy:** a campaign starts within the cron interval, at most 15 seconds after its time by default. In the browser check it started 3 seconds after.

## 3. Real emails and address checks

**Real SMTP.** No code change is needed. Put Gmail (or any SMTP server) details in `.env`; see the README section "Sending real emails". Gmail needs an App Password. Ethereal-only features, such as the "View" link, disappear automatically.

**Address checks.** Here is what can and can't be checked:

| Check | How | Result |
| ----- | --- | ------ |
| Format | `express-validator isEmail` (since Phase 3) | Rejects `priya@`, `a b@x.com` |
| Domain can receive mail | DNS MX lookup (new) | Rejects `gmial.com`, made-up domains, and null-MX domains like `example.com` |
| Mailbox exists | Not possible reliably | Gmail and others hide this to stop address harvesting. The only proof is sending and receiving no bounce. |

How the domain check behaves:

- **Not found** → reject with a clear message. The add or edit form shows it under the Email field, and import lists the row as invalid.
- **No MX but an A record** → accept, because mail servers fall back to the A record (RFC 5321).
- **DNS unreachable**, a timeout, or DNS that says "not found" for everything (offline or sandboxed networks; detected by also looking up gmail.com) → **allow**. It is better not to block real people when we can't tell.
- Each domain is looked up once per import, 10 at a time, and answers are cached for an hour.

## 4. APIs

| Method | Path | Notes |
| ------ | ---- | ----- |
| POST | `/api/campaigns/:id/schedule` | `{ scheduledAt }`. `200` → `{ campaign, recipients }`. `400` for a bad time or no recipients. `409` if not a draft or scheduled. `404` if it's another user's campaign |
| POST | `/api/campaigns/:id/cancel` | `200` → cancelled. `409` "Only scheduled campaigns can be cancelled" or "Too late to cancel…" |
| PUT  | `/api/campaigns/:id` | Now also accepts cancelled campaigns and turns them back into drafts. Scheduled campaigns return `409` (cancel first) |
| POST, PUT | `/api/contacts`, `/api/contacts/:id`, `/api/contacts/import` | Can now return `400` with `errors: [{ field: 'email', message: 'The domain … does not exist or cannot receive email' }]`; import lists such rows under `invalid` |

## 5. Testing

Automated: **128 tests in 10 files, all passing**. The 22 new ones are:

- **Scheduling:**
  - scheduling and rescheduling
  - time validation (missing, not a date, past, under 1 minute ahead, over a year)
  - no recipients → 400; already sent → 409; editing while scheduled → 409; another user's campaign → 404
- **Scheduler:**
  - nothing happens before the time; it sends exactly once when due; later ticks don't send again
  - campaigns missed while the server was down are sent
  - two workers racing: exactly one sends
  - overlapping ticks share one run
  - a deleted template → failed with the reason
  - contacts who unsubscribed after scheduling are skipped
- **Cancel:**
  - the scheduler never sends a cancelled campaign
  - a cancelled campaign can be edited (back to draft) or deleted
  - only scheduled campaigns can be cancelled; "Too late" once sending has started
  - cancel racing the scheduler: exactly one wins
- **Domain check (fake DNS):**
  - MX → ok; A record only → ok; missing domain → rejected; null MX → rejected
  - DNS timeout → allowed; DNS that fails for everything → allowed
  - results are cached
  - add and edit return a field error; an import lists bad domains as invalid and looks each domain up once

Browser check (headless Chrome, Asia/Kolkata time zone, real API and local SMTP catcher):

- The schedule dialog defaulted to 1 hour ahead (rounded), showed "Your time zone: Asia/Calcutta" and the "3 subscribed contacts … (in 1 hour)" summary. A past time showed "Choose a time at least 1 minute in the future".
- I scheduled a campaign 2 minutes ahead. The page showed "in 2 minutes", and editing it was blocked with "Cancel the schedule first".
- A second campaign: Change time to 3 days later worked. Cancel schedule showed a confirmation and then the Cancelled view. "Edit and send again" opened the editor with a notice, and saving turned it back into a draft.
- The campaigns list showed "Scheduled Dec 22, 12:13 AM", and the Scheduled tab worked.
- **The scheduler sent the first campaign by itself. The page switched to Completed 3 seconds after the scheduled time, with 3 of 3 accepted, and the SMTP catcher received all 3 emails.**

DNS lookups don't work inside my build environment, so the real-DNS path (Gmail MX and so on) is covered only by the fake-DNS tests. On a normal internet connection it uses real DNS.

## 6. Known limitations / remaining bugs

- A campaign can start up to `SCHEDULER_CRON` (15 seconds) late. Lower the interval if needed.
- If the server is off at the scheduled time, the campaign is sent when the server starts again, late rather than skipped. There is no "skip if more than X hours late" option.
- Cancelling a campaign **while it is sending** isn't supported. Emails already accepted by SMTP can't be recalled anyway.
- Rescheduling uses the same dialog. There is no repeating schedule (for example every Monday).
- The domain check can't detect mailboxes that don't exist, and it allows addresses when DNS is unavailable.
- With Gmail, bounces arrive later as emails in your Gmail inbox. MailFlow doesn't read them, so such emails still show as "Sent" (accepted).

## 7. Interview questions

1. **Why not use `setTimeout` or one cron job per campaign?** Timers live in memory. A restart or crash loses them, and with two servers both would fire. Keeping the state in the database and polling makes it durable and safe with several servers.
2. **How do you stop two servers sending the same scheduled campaign?** With an atomic conditional update (`findOneAndUpdate` filtered on `status: 'scheduled'`). MongoDB applies it to one document atomically, so only one caller gets the document back. A unique index on (campaignId, contactId) is a second safety net.
3. **What if the server was down at the scheduled time?** The next tick, which also runs at startup, finds `scheduledAt <= now` and sends it. Nothing is lost, only delayed.
4. **What happens if the user cancels at the exact moment the scheduler starts it?** Both are conditional updates on the same status. MongoDB serialises them, so exactly one succeeds. A test runs this race.
5. **How do you handle time zones?** Store UTC. The browser converts local `datetime-local` input to an ISO UTC string and displays times in the user's zone, with the zone name visible.
6. **Why check recipients at send time, not schedule time?** The list can change. Unsubscribes must be respected at the moment of sending, which is also a legal requirement.
7. **How can you tell whether an email address is real?** Format, then a DNS MX lookup for the domain. Mailbox existence can't be confirmed reliably; SMTP `RCPT TO` probing is blocked or faked by most providers and looks like spam behaviour. The real signal is bounces after sending.
8. **What is a null MX?** An `MX 0 .` record (RFC 7505) that says the domain accepts no email, for example `example.com`.
9. **Why allow an address when DNS fails?** It's a trade-off. A broken network shouldn't stop users adding real contacts. The check is a helper, not a security boundary.
10. **How would you scale scheduling?** Use a job queue with delayed jobs (BullMQ or Agenda), or keep the MongoDB poller and add a lease or heartbeat on claimed campaigns so a crashed worker's campaign is picked up again.
