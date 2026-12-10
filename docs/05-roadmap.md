> **STATUS: NOT APPROVED. Superseded pending review of all 36 brief sections.** Only sections 01–06 have been received. The phases and dates below are a preliminary draft and will be rewritten.

# Development Roadmap

**Timeline:** today is 2026-12-10, which leaves 15 days to Christmas. The full brief is several months of work at the quality you asked for. Below is a **Christmas release** that is real and polished, followed by a planned continuation. Each phase ends with a test gate and a checkpoint with you.

## Christmas release (Dec 10 → Dec 23, with two days of buffer)

### Phase 0: Foundation (Dec 10–11)
- Dedicated Google account, Firebase project on Spark (billing never linked), GitHub repo
- Monorepo, brand tokens, fonts, two Hosting sites, emulator setup
- `firestore.rules` and the rules test suite

**Acceptance criteria:**
- Rules tests prove that anonymous users and non-allowlisted signed-in users can read nothing private.
- The public URL shows only the neutral holding page.
- The Firebase console shows "Spark".

### Phase 1: App shell, people and horses (Dec 12–14)
- Sign-in, owner allowlist, mobile shell (bottom nav, quick-add, search)
- Settings with the preloaded business profile
- Clients and riders, horses with care dates

**Acceptance criteria:**
- On a mid-range Android phone, the app installs as a PWA.
- Adding a client takes under 30 seconds.
- Search returns results instantly.
- Lighthouse PWA and accessibility scores are 90+.

### Phase 2: Lessons and credits (Dec 14–16)
- Day and week schedule, one-tap "Completed / No-show / Cancelled"
- Credit ledger and packages

**Acceptance criteria:**
- Credit math matches rules R7–R11 in unit tests.
- Recording a completed lesson takes 2 taps from Today.

### Phase 3: Billing (Dec 16–19)
- Service catalog, invoices (draft → issued → paid/void), payments with allocation
- Balances, board agreements with generate-month
- PDF invoices and statements in brand styling

**Acceptance criteria:**
- Unit tests for R1–R4, R12 and R13.
- Balances reconcile against a recomputation.
- The PDF can be shared from Android to text or email.

### Phase 4: Website in private preview (Dec 19–22)
- Pages built from your remaining brief, Donna's report and the brand board
- Draft editor, photo upload with compression, inquiry form
- Preview, Coming Soon, Publish and Unpublish controls

**Acceptance criteria:**
- Logged out, the public URL never shows draft content (automated test).
- Inquiries arrive in the app.
- Lighthouse performance 90+ on mobile.

### Phase 5: Gift readiness (Dec 22–23)
- JSON and Excel backup/restore
- CSV exports
- "Welcome, Esther" first-run guide
- Handoff checklist and a printed quick-start card
- Full testing checklist pass

## After Christmas (with Esther's input)
- Phase 6: Expenses with receipt photos, P&L and monthly/annual reports (Excel)
- Phase 7: Staff accounts and the permissions UI
- Phase 8: Gift certificates (sell, redeem, PDF certificate)
- Phase 9: Public launch: Esther approves the content, optional custom domain, Google Business Profile link, noindex removed
- Phase 10: Handoff of project ownership to Esther and removal of the builder's access

If you want expenses and reports in the Christmas release, the trade is less website polish. I'd keep the order above, because Esther can use the money tools from day one while the website waits for her approval anyway.
