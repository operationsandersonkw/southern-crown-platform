# Known Limitations (Spark plan)

1. **No automatic email or SMS for new inquiries.** Esther sees them as a badge in the app.
   - Free optional add-on: a third-party form relay such as Web3Forms or EmailJS free tier. It sends visitor data to a third party and has monthly caps, so it is not enabled by default.
2. **No automatic push notifications.** FCM sending needs a server.
3. **Backups are manual downloads**, with in-app reminders. There is no point-in-time recovery.
4. **No scheduled jobs.** Monthly board invoices and reminders are owner-triggered.
5. **No online card payments.** Payments are recorded manually; invoices can show Venmo or Zelle details.
6. **Photo quality is capped** at about 1600 px, compressed. That is fine for the web but is not an archive of originals. Esther should keep her originals in Google Photos.
7. **Quota pause.** In the unlikely event that daily free quotas are exceeded, the site or app pauses until midnight Pacific. It is never billed.
8. **Spam protection** relies on rules validation, a honeypot and throttling.
   - App Check with reCAPTCHA may be added if its free tier can be confirmed without a billing account. To be verified in Phase 4.
9. **Offline use**: viewing and recording work offline and sync later. Invoice numbering needs a connection.
