# Known Limitations (Spark plan)

1. **Inquiries start email-based** (proposed D17): prefilled email, tap-to-call and tap-to-text. The protected in-app form exists but stays off until App Check is verified on Spark. With the form on, there is still no automatic email or SMS alert, only an in-app badge.
2. **No automatic push notifications.** FCM sending needs a server.
3. **Backups are manual downloads**, with in-app reminders. There is no point-in-time recovery.
4. **No scheduled jobs.** Monthly board invoices and reminders are owner-triggered.
5. **No online card payments.** Payments are recorded manually; invoices can show Venmo or Zelle details.
6. **Photo quality is capped** at 2000 px (hero) and 1200 px (standard), compressed WebP. That is fine for the web but is not an archive of originals. Esther should keep her originals in Google Photos.
7. **Quota behavior** differs by product (see `11-technical-evaluations.md` §1):
   - Firestore read, write and delete quotas reset daily, at about midnight Pacific.
   - Firestore and Hosting **transfer** quotas are monthly.
   - A Hosting transfer overrun **disables the website until the 1st of the next month**. Images are served from Firestore and cached in the browser to keep Hosting transfer small.
   - It is never billed.
8. **App Check monthly allowance** is 10k reCAPTCHA assessments. If it runs out while enforcement is on, the public site's database requests fail for the rest of the month. Mitigated by a long token lifetime, and avoided entirely while inquiries are email-based.
9. **Offline use**: viewing and recording work offline and sync later. Invoice numbering needs a connection.
