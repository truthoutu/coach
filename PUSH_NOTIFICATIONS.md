# Web push notifications (Firebase Cloud Messaging)

Browser notifications for the storefront, wired into the existing Next.js app,
Prisma database, and admin dashboard. Nothing else in the stack was replaced:
no auth system was introduced, no new database was added, and the admin password
that already gates `/admin` is still the only human credential.

## What it does

| Piece | Where | Notes |
|---|---|---|
| Opt-in control | `src/components/notifications/NotificationOptIn.tsx` | Footer (inline) and order tracker (panel). Permission is requested **only** on click. |
| State + foreground toasts | `src/components/notifications/PushProvider.tsx` | Mounted once in `src/app/layout.tsx`. |
| Browser SDK wrapper | `src/lib/firebase/client.ts` | Dynamic imports — a visitor who never opts in downloads no Firebase code. |
| Service worker | `public/firebase-messaging-sw.js` | Renders background notifications and handles clicks. The only SW in the project. |
| Server service | `src/lib/push/messaging.ts` | `notifyEmail`, `notifyFids`, `notifyFid`, `broadcast`, `audienceSummary`. |
| Public API | `/api/push/installations`, `/api/push/test` | Browser self-registration, unregister, self-test. |
| Admin API | `/api/admin/push` | Read audience + send. Behind the store password. |
| Admin UI | `/admin` → **Notifications** | Compose, confirm, send, read back FCM's answer. |
| Storage | `PushInstallation`, `PushNotification` | `prisma/migrations/20261206010000_push_notifications` |

### FID-based registration, not registration tokens

The browser uses `register()` + `onRegistered()` from `firebase/messaging`
(firebase 13.4.0) and the server addresses devices with `fid` on
`firebase-admin`'s `FidMessage` / `FidMulticastMessage` (firebase-admin 14.5.1).
`getToken()` is **not** used anywhere; in these SDK versions `TokenMessage` is
marked `@deprecated` in favour of `FidMessage`.

### Data-only messages

The server never sets a `notification` field. It sends `data` only, and the
service worker draws the notification itself. That is what makes the dedupe
`tag` work (a repeated event replaces the existing notification instead of
stacking a second one) and keeps the click destination under our control. When a
tab is focused the message arrives through `onMessage` instead, and the app shows
an in-page toast rather than an OS notification.

## Who receives what

Every send resolves to a set of FIDs on the server (`src/lib/push/messaging.ts`)
before FCM is involved, so "who gets it" is decided by the rows in
`PushInstallation`, not by FCM topics.

| Event | Code path | Recipients |
|---|---|---|
| Order status changes (`CONFIRMED`, `PROCESSING`, `SHIPPED`, `DELIVERED`, `CANCELLED`) | `src/app/api/orders/[number]/status/route.ts` → `notifyEmail(order.email)` | Enabled rows whose `email` equals the order address (`TRANSACTIONAL`, high urgency) |
| Staff replies to an order message | `src/lib/checkout/messages.ts` → `notifyEmail(order.email)` | Same as above; customer-sent messages never notify |
| "Send a test to this device" | `/api/push/test` → `notifyFid` | The browser that asked, and only that one (3 per 5 min) |
| Admin → Notifications → compose | `/api/admin/push` → `broadcast` / `notifyEmail` / `notifyFids` | All enabled rows, one topic, one address, or hand-picked FIDs |

**The address is the identity.** There are no customer accounts, so an
order-specific push can only reach a browser whose row carries that order's
email:

- Opting in from the **order tracker** passes the address, so status changes and
  replies arrive there.
- Opting in from the **footer** has no address to pass — that browser receives
  announcements only, until it opens an order tracker, which links it
  (`PushProvider.linkEmail`, one `POST /api/push/installations` per
  address/installation pair, no prompt).
- The tracker's address survives a reload via the saved active order, so a
  returning visitor still links correctly. A visitor who opens
  `/checkout?order=…` in a fresh browser with no saved checkout has no address
  to offer and is not linked to anything.

## Environment variables

Public (inlined into the browser bundle — these are identifiers, not secrets):

```
NEXT_PUBLIC_FIREBASE_API_KEY
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN
NEXT_PUBLIC_FIREBASE_PROJECT_ID
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID
NEXT_PUBLIC_FIREBASE_APP_ID
NEXT_PUBLIC_FIREBASE_VAPID_KEY          # Web Push certificate → "Key pair" PUBLIC key
NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID     # optional
```

Private (server only — **never** prefix these with `NEXT_PUBLIC_`):

```
FIREBASE_SERVICE_ACCOUNT_JSON           # the whole service-account JSON, one line
# …or the three fields from that JSON instead:
FIREBASE_PROJECT_ID
FIREBASE_CLIENT_EMAIL
FIREBASE_PRIVATE_KEY                    # keep the \n escapes; they are un-escaped on read
```

`GOOGLE_APPLICATION_CREDENTIALS` also works if the host supplies application
default credentials instead.

If the public values are missing, the opt-in control renders nothing (rather
than offering a button that cannot work). If the private values are missing,
`/admin` → Notifications shows a banner and every send returns
`skipped: "firebase-not-configured"`.

> Locally, `NEXT_PUBLIC_FIREBASE_VAPID_KEY` is the easy one to leave blank — and
> a blank value hides the opt-in entirely, which reads as "push is broken"
> rather than "one variable is empty". The key is public (it ships in the
> production bundle), so copying the production value into `.env.local` is the
> fastest way to exercise the browser half on localhost. Sending still needs the
> service account, which is server-only and deliberately not in the repo.

### Checking what the server actually has

`GET /api/admin/push` (with the store Basic credential) reports both halves, so a
misconfiguration names the variable instead of leaving you to guess:

```json
{
  "config": { "configured": false, "source": "none", "problem": "missing-service-account" },
  "web":    { "configured": false, "missing": ["NEXT_PUBLIC_FIREBASE_VAPID_KEY"] }
}
```

`config.problem` is one of `missing-service-account`,
`invalid-service-account-json` (pasted wrong / truncated) or
`incomplete-service-account` (parsed, but a field is empty); `source` is
`service-account-json`, `separate-fields` or `application-default`. `web.missing`
lists absent `NEXT_PUBLIC_*` names — remember those are baked in at **build**
time, so they require a redeploy, not just a restart.

The service account is read through a defensive parser: surrounding whitespace, a
double-encoded blob (JSON pasted with its outer quotes) and a twice-escaped
`\\n` in the key are all handled. Nothing about it is ever logged — a bad value
logs the *name* of the variable, never its contents.

The routes that touch `firebase-admin` (`/api/admin/push`, `/api/push/test`,
`/api/orders/[number]/status`) declare `export const runtime = "nodejs"`
explicitly: the Admin SDK needs Node's `https` and `crypto`, so they must never
be moved to the Edge runtime.

## Firebase Console setup (manual, once)

1. Create (or open) a Firebase project.
2. **Project settings → General → Your apps → Web** — register the site, then
   copy the config values into the `NEXT_PUBLIC_FIREBASE_*` variables.
3. **Project settings → Cloud Messaging → Web configuration → Web Push
   certificates** — generate a key pair, copy the *public* key into
   `NEXT_PUBLIC_FIREBASE_VAPID_KEY`.
4. **Project settings → Service accounts → Generate new private key** — put the
   JSON into `FIREBASE_SERVICE_ACCOUNT_JSON` (or split it into the three
   variables above).
5. Nothing needs to be enabled for the HTTP v1 API; the Admin SDK uses it
   directly with the service account.

## Database

```bash
npx prisma migrate deploy     # applies 20261206010000_push_notifications
```

The migration is additive and re-runnable (`CREATE TABLE IF NOT EXISTS`). It
adds two tables and touches nothing that already exists. `npx prisma db push`
also works if that is how this database is managed.

## Deployment

1. Add all variables above to the host (Vercel: Project → Settings →
   Environment Variables). Mark the four private ones as **Sensitive**.
2. `firebase-admin` is already listed in `serverExternalPackages` in
   `next.config.ts`, so it is required at runtime rather than bundled — do not
   remove it.
3. `/api/admin/push` and the push routes run on the Node.js runtime (they need
   `firebase-admin` and Prisma). They are not edge-compatible.
4. Deploy. The service worker is a static file in `public/`, so it is served from
   `/firebase-messaging-sw.js` with no build step of its own.
5. After deploying, bump the cache if the SW changed: browsers update a service
   worker on navigation, but the *old* one keeps running until every tab closes.

## Test procedure

| # | Step | Expected |
|---|---|---|
| 1 | Open the site in a normal (not private) window | No permission prompt appears |
| 2 | Scroll to the footer | "Get order updates & new arrivals" + **Enable notifications** |
| 3 | Click **Enable notifications** | Browser permission prompt appears *now* |
| 4 | Allow | Button becomes "Turn off"; success text appears |
| 5 | DevTools → Application → Service workers | `firebase-messaging-sw.js` activated |
| 6 | `/admin` → Notifications | "Reachable installs" goes up; the browser is listed (id truncated) |
| 7 | `/admin` → Notifications → *Test one installation* → Send through the confirm step | Device shows "COACH test notification" |
| 8 | Open `/admin` → Notifications → *All subscribed* with a short message | Notification arrives on the device; "Recent sends" logs `accepted/requested` |
| 9 | Switch to another tab so the site is in the background, then send again | Notification appears as an OS notification |
| 10 | Click that notification | Focuses/opens the destination path, not an external URL |
| 11 | Bring the site to the foreground, send again | In-page toast bottom-left; no OS notification |
| 12 | Repeat on a second browser/device with the same email | Both appear as separate installations; an email send reaches both |
| 13 | Turn notifications off, then send | Row shows `off`; send reports `0` accepted or skips |
| 14 | Block notifications in site settings, then reload | Footer shows the "Notifications are blocked" instructions |
| 15 | `curl -X POST https://<site>/api/admin/push -d '{}'` with no credentials | `401` from the proxy; nothing is sent |
| 16 | Enable from the **footer**, then open an order's tracker | "Notifications are on"; the row gains the order's email (admin table shows it) |
| 17 | As staff, reply to the customer's message on that order | "Reply from COACH" arrives on the customer's device and opens the tracker |

Test on desktop Chrome and Firefox, and on Android Chrome. **iOS/iPadOS
requires the site to be added to the Home Screen** (Safari only exposes web push
to installed web apps, iOS 16.4+); a plain Safari tab cannot subscribe.

### What "delivered" means here

FCM accepting a message (`accepted`) means it was queued for delivery. There is
no client-side receipt in this implementation, so the UI deliberately says
"handed to FCM" and never "delivered". The only real proof is the notification
appearing on the device — which is what steps 7–10 check.

## Security model

- **No customer accounts exist**, so "the authenticated user" is the order email.
  The tracker links a browser to the address on the order; announcements work
  without any email at all. `PushInstallation.userId` exists for a future account
  system and is null on every row today.
- A FID is a bearer value: it is never returned in full to any browser other than
  the one that owns it, never logged, and truncated to 8 characters in the admin
  table.
- Registration is anonymous by necessity, so it is bounded instead of trusted:
  a fixed-window limiter (20/min) plus strict validation. The limiter is
  per-process — a speed bump on a multi-instance host, not a quota.
- Sending requires the store Basic password. `src/proxy.ts` enforces it for
  `/api/admin/*`, and `writeGuard` re-checks it inside the handler. This is
  `writeGuard`, not `adminGuard`: the latter wants an `x-admin-key` header no
  browser sends, which is why `/api/admin/alerts` currently 401s.
- Service-account credentials are read only inside `src/lib/push/messaging.ts`,
  which is `server-only`; importing it from a client component fails the build.
- `webpush.fcmOptions.link` and the SW's click handler both accept same-origin
  paths only, so a composed notification cannot send a customer off-site.

## Known limitations

- **Per-process rate limiting.** No Redis in this deployment.
- **`public/firebase-messaging-sw.js` pins the compat SDK to 13.4.0** via the
  gstatic URL. When `firebase` is upgraded, that version string must be updated
  in the same commit, or the SW and the page SDK drift apart.
- **No delivery receipts or open tracking** — deliberate; see above.
- **Not every failure is permanent.** Only `invalid-argument` /
  `not-registered` / `sender-id-mismatch` style codes disable an installation.
  Transient failures leave the row enabled and are visible in the send log.
- **One event is wired today:** every fulfilment status change on an order
  (`PATCH /api/orders/[number]/status`) notifies the browsers linked to that
  order's email, and that path is verified. The service also exports
  `notifyEmail` / `broadcast` / `notifyFids`, which is what an order-message
  reply or a bot would call — those call sites are not wired yet.
- **Admin replies do not push yet.** The `OrderMessage` thread is polled by the
  browser; adding a push there means calling `notifyEmail` after an admin
  message is stored in `src/lib/checkout/messages.ts`.

