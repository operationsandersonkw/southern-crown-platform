# Decision Log

| # | Date | Decision | Why | Status |
|---|---|---|---|---|
| D1 | 2026-12-10 | Firebase Spark only. No billing account is ever linked. | Free tier requirement; a quota overrun pauses service but never charges. | Proposed |
| D2 | 2026-12-10 | No Cloud Storage. Images are compressed in the browser and stored as chunked Firestore docs. | Storage needs Blaze for new projects. | Proposed |
| D3 | 2026-12-10 | No Cloud Functions. Inquiries are a validated create-only Firestore write. Recurring billing is owner-triggered. | Functions need Blaze. | Proposed |
| D4 | 2026-12-10 | Two Hosting sites (public site + admin PWA) in one project and one repo. | Keeps the code apart, gives clean PWA scope, and maps easily to a custom domain later. | Proposed |
| D5 | 2026-12-10 | Roles live in `users/{uid}` docs that rules read, not custom claims. | Custom claims need a server. | Proposed |
| D6 | 2026-12-10 | Financial data lives in separate collections from operational data. | Rules protect whole documents, not fields. | Proposed |
| D7 | 2026-12-10 | Public content is served only from `sitePublished`, which an owner Publish action fills. | A real private preview, not security by obscurity. | Proposed |
| D8 | 2026-12-10 | Money is stored in integer cents; issued invoices are immutable and corrected by void and reissue. | Accounting integrity. | Proposed |
| D9 | 2026-12-10 | A dedicated business Google account owns the project and repo. | Clean handoff, nothing tied to personal accounts. | Proposed (needs your OK) |
| D10 | 2026-12-10 | Google sign-in plus an allowlist. | Esther already uses Gmail, so she needs no new password. | Proposed |
| D11 | 2026-12-10 | Use **Cinzel** (free, OFL) in place of **Trajan Pro** from the brand board. | Trajan Pro is a commercial Adobe font, and self-hosting it on the web needs a paid license. Cinzel is a free font in the same Roman-capital style and the brief names it. | Proposed |
| D12 | 2026-12-10 | Seed the service catalog with the known internal prices, all `showOnWebsite: false`: lesson $75, 4-pack $240, 8-pack $440, full board $750/mo. | Esther can bill from day one. Whether to publish prices is her call. | Proposed |
| D13 | 2026-12-10 | Address display is a setting: full street address or "Senoia, GA – directions on request". Default is the city only. | The property is also a private residence. | Proposed |
| D14 | 2026-12-10 | Service area defaults to the brief's list, plus Fayette County and Hampton from her Facebook About. Editable. | It matches what she publishes herself. | Proposed |
| D15 | 2026-12-10 | Parties and photo sessions are built as an Events section that stays unpublished. | The report marks them as proposed, not existing services. | Proposed |
