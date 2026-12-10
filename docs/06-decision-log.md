# Decision Log

| # | Date | Decision | Why | Status |
|---|---|---|---|---|
| D1 | 2026-12-10 | Firebase Spark only. No billing account is ever linked. | Free tier requirement; quota overruns stop that service for its window (daily or monthly) but never charge. | Approved in principle (Dec 10) |
| D2 | 2026-12-10 | No Cloud Storage. Images are compressed in the browser and stored as chunked Firestore docs. | Storage needs Blaze for new projects. | Under review: see 11-technical-evaluations §3 (revised design) |
| D3 | 2026-12-10 | No Cloud Functions. Inquiries are a validated create-only Firestore write. Recurring billing is owner-triggered. | Functions need Blaze. | Partly approved (manual board billing with draft review). Inquiries under review (D17) |
| D4 | 2026-12-10 | Two Hosting sites (public site + admin PWA) in one project and one repo. | Keeps the code apart, gives clean PWA scope, and maps easily to a custom domain later. | Approved in principle (Dec 10); now delivered via two projects if D16 is approved |
| D5 | 2026-12-10 | Roles live in `users/{uid}` docs that rules read, not custom claims. | Custom claims need a server. | Proposed |
| D6 | 2026-12-10 | Financial data lives in separate collections from operational data. | Rules protect whole documents, not fields. | Proposed |
| D7 | 2026-12-10 | Public content is served only from `sitePublished`, which an owner Publish action fills. | A real private preview, not security by obscurity. | Approved in principle (Dec 10) |
| D8 | 2026-12-10 | Money is stored in integer cents; issued invoices are immutable and corrected by void and reissue. | Accounting integrity. | Proposed |
| D9 | 2026-12-10 | A dedicated business Google account owns the project and repo. | Clean handoff, nothing tied to personal accounts. | Approved in principle with conditions: see 11-technical-evaluations §5 |
| D10 | 2026-12-10 | Google sign-in plus an allowlist. | Esther already uses Gmail, so she needs no new password. | Proposed |
| D11 | 2026-12-10 | Use **Cinzel** (free, OFL) in place of **Trajan Pro** from the brand board. | Trajan Pro is a commercial Adobe font, and self-hosting it on the web needs a paid license. Cinzel is a free font in the same Roman-capital style and the brief names it. | Approved (Dec 10) |
| D12 | 2026-12-10 | Seed the service catalog with the known internal prices, all `showOnWebsite: false`: lesson $75, 4-pack $240, 8-pack $440, full board $750/mo. | Esther can bill from day one. Whether to publish prices is her call. | Approved: prices hidden until Esther approves |
| D13 | 2026-12-10 | Address display is a setting: full street address or "Senoia, GA – directions on request". Default is the city only. | The property is also a private residence. | Approved (Dec 10) |
| D14 | 2026-12-10 | Service area defaults to the brief's list, plus Fayette County and Hampton from her Facebook About. Editable. | It matches what she publishes herself. | Proposed |
| D15 | 2026-12-10 | Parties and photo sessions are built as an Events section that stays unpublished. | The report marks them as proposed, not existing services. | Revised: party and photo packages preconfigured as editable drafts that Esther can activate or deactivate |
| D16 | 2026-12-10 | Use two Firebase projects: Business (private) and Website (public, published content only). | Quota and security isolation: public traffic can't exhaust or expose business data. | Proposed: needs your OK |
| D17 | 2026-12-10 | Inquiries start email-based. The protected Firestore form, with App Check, anonymous-auth throttle and a daily cap, is built but toggled off. | No free safeguard set guarantees flood resistance, and the App Check allowance is a single point of failure. | Proposed: needs your OK |
| D18 | 2026-12-10 | Images are stored as size variants (480/1200/2000 px WebP) in their own documents, kept apart from content, cached in the browser by version, behind a `MediaStore` interface. | Firestore's 1 MiB document limit, transfer budget, and a future migration path. | Proposed |
| D19 | 2026-12-10 | Approved in principle: downloadable backups with a **tested** restore. Editable branding, with Esther's original logo kept. Placeholder imagery. Universal enable/disable that never deletes history. | Your approval on Dec 10. | Approved in principle |
| D20 | 2026-12-10 | Basic expense recording and income/expense summaries are **not** deferred by default. | Your instruction. | Approved |
