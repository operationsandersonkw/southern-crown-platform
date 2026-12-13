# Known Limitations

## Free-tier (Spark)
- **Capacity estimates are estimates, not guaranteed capacity.** Actual behavior is verified in P0 and watched on the Usage dashboard.
- **Quotas behave differently by product** (`11` §1).
  - Firestore reads, writes and deletes reset daily, at about midnight Pacific.
  - Firestore and Hosting **transfer** limits are monthly.
  - Going over the Hosting transfer limit disables the public site until the 1st of the next month. The business app is in a separate project and is unaffected.
- **No server code:** no automatic emails, SMS, push notifications or scheduled jobs. Monthly board billing and reminders are started by Esther.
- **Backups are manual downloads,** with reminders. There is no point-in-time recovery.
- **Photos** are stored as compressed variants, up to 2000 px for hero images and 1200 px standard. Originals are not archived; Esther keeps those in Google Photos.

## Product
- **Inquiries** arrive by email, call or text, and Esther logs them by hand in the tracker.
  - *Future enhancement:* a public database inquiry form. It would need App Check (10k free checks a month), anonymous-auth throttling and a daily cap (see `11` §4). Not built.
- **No online payments, card storage or bank connections.** Payments are recorded manually.
- **Offline:** viewing, notes and scheduling work offline. Financial actions need a connection.
- **Not tax accounting.** Exports are for her accountant.
- **January items** (if DF1–DF6 are approved): shows, the events workflow, recurring lessons and conflict warnings, the staff management UI, the event-performance report.

## Financial engine (Dec 12)
- **Query re-verification.** Client transactions cannot re-run a query, so the commit re-checks every document the preview read, but cannot notice a document that newly matches a query afterward (for example a horse-use credit earned between preview and commit). Commands are written so that this only makes results more conservative (a new earning is applied next month instead of this month). A reversal landing in that window can leave a small negative horse-use carry-forward, which is the H4 behaviour anyway.
- **Board corrections and horse-use.** Correcting a board amount does not re-calculate the horse-use credit already applied to that month. The correction preview names the applied credit and, if board would fall below it, offers a suggested manual horse-use adjustment (a separate, audited command). Accepted for Christmas (D45).
- **Opening balances** are entered once per account. Later changes use adjustments, so the start-date picture is never rewritten.

## Care visits (Dec 12)
- **Collected from owners** is shown per care invoice (paid / partly paid) rather than per visit line, because a payment settles an invoice, not an individual line.
- **After reconciling**, a visit can no longer be edited. A later mistake is fixed with a charge removal, credit memo or expense reversal, all of which keep their own audit trail.
- **Holding / handling fees** stay at $0 and disabled (C6); there is no fee line in the visit form yet.

## One-tap demo (Dec 12)
- A visitor's demo belongs to that browser. Clearing site data, or opening the link on another device, starts a new demo.
- Visitor demos unused for 7 days are deleted automatically each night (D55), once Katie has run the one-time `deploy/setup-janitor.sh`. A demo someone is still using is kept. Each run deletes at most about 12,000 documents (roughly 40 demos) to stay inside the free daily quota; any remainder goes the next night.
- Free-tier daily limits are shared by all visitors: about 20,000 writes per day, which is roughly 60–70 new demos a day. Past that, new demos fail with a clear message until the quota resets at midnight Pacific time. This costs nothing.
- If sample loading is interrupted partway, Try again finishes the settings, but the sample data may be incomplete. Start over gives a complete fresh demo.
- Until Anonymous sign-in is enabled in the demo project, visitors appear in Firebase Authentication as `v-…@visitor.invalid` accounts. Start over deletes them; the cleanup removes the rest.

## Website Studio (Dec 12, stage 1)
- Photos, announcements and testimonials come in the next stages, so sections show neutral photo frames for now.
- One editor at a time per page: saving detects a change made on another device and keeps your edits, but does not merge them.
- On a computer-sized preview, the large headline section is not yet edge to edge (polish item).

## Storage proof of concept (Dec 13, D60)
- Demo only (More → Storage test). Uses a test Google account and fictional files; not in the business app (build check).
- The real Google sign-in can't be reached from the build machine, so the Drive connection itself is first exercised on Katie's phones. The live deploy test confirms the Google window opens under the demo's security policy.
- Measurements stay on the tester's device until shared. The one test image in Firestore lives in the visitor's own demo space and is removed by the daily cleanup.
- Staff uploads with their own Google accounts would create files they own; the ownership approach is decided before the real build (docs/15 §4).

## Website Studio stage 3 (Dec 13)
- An ended announcement stays in the published data until the next publish, but the public site hides it from its last day on (checked in the visitor's browser against the barn's date).
- At most 8 announcements and 8 quotes appear in one section (the public site's limit); the newest announcements are chosen first.
- Quotes typed into a Testimonials section before this change are ignored; quotes now come only from the Testimonials list.
- Open item (storage test, iPhone engine): in one automated run, "Start over" stalled after the Google window had been opened and closed in the same tab. The live test now runs the storage check in its own tab and passes; Katie's iPhone test should note whether Start over works after using the storage test. Demo-only; investigated if it shows up on a real phone.

## Demo cleanup (Dec 13)
- Active: daily at 3:17 am Eastern (08:17 UTC). First dry run passed Dec 13 (0 to delete; the oldest visitor demos are from Dec 12). The first real deletions are expected around Dec 19–20, once demos pass 7 days unused.
- New Google permissions can take a few minutes to apply: the first dry run right after setup was refused and passed on retry five minutes later.

## Assignments B and C (Dec 13 overnight)
- **Sample horse pictures are drawn illustrations**, not photographs: there is no licensed photo source reachable from the build machine, and real photos need the approved storage. Every one carries a "Sample" label, and sample records say "sample". They exist only in demo data.
- Adding photos and documents is shown but switched off until storage is connected (Assignment 5); nothing uses a temporary or public workaround.
- Board due-date policy: a month that has already started keeps the policy it began with, so every account in that month gets the same due date. Older barns' settings are read as "during the month, last day" until saved.
- Late fees are never added automatically. When the setting is on, Today suggests the fee for each board invoice past the grace period; it is added only when Esther taps "Add fee" and confirms, and it goes on the client's next invoice (category "Other").
- Repeating lessons fill the next 8 weeks and top up when Lessons is opened. A lesson changed on its own keeps its change if the series is later changed from an earlier date.
- Ending or changing a series marks its later scheduled lessons as canceled and hidden (lessons are never deleted, by rule). They do not appear in lists.
- Backups are downloaded to the device (a full backup file and spreadsheets). There is no automatic or cloud backup; restoring from a backup file is not built yet.
- New lesson types, packages and board types can be added and priced, but not renamed or deleted yet (turn them Off instead).
- Horse records (health, rides, contacts) are barn-only. The sharing flag exists for the future owner portal, which is not built.
