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
