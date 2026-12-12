# Decision Log

**Plan approved by Katie on Dec 11, 2026.** P0 has started. Minor implementation choices that are consistent with this log don't need re-approval. Material changes are escalated.

| # | Decision | Status |
|---|---|---|
| D1 | Firebase Spark only. No billing account is ever created or linked. | Approved |
| D2 | No Cloud Storage or Cloud Functions; neither is available on Spark. | Approved (consequence of D1) |
| D3 | No scheduled jobs. Monthly board billing is manual, with a draft review. | Approved |
| D4 | Separate Hosting sites for the public website and the private app. | Approved (delivered through D16) |
| D5 | Roles and permissions live in `users/{uid}` documents that rules check, not custom claims (those need a server). Access is invitation-only. | **Approved** |
| D6 | Financial data lives in finance-only collections; rules secure whole documents. | **Approved** |
| D7 | Authenticated private preview. The public site shows only published content, gated by site mode. | Approved |
| D8 | Money in integer cents. Finalized invoices are immutable. Corrections are reversals. | Approved (§24, §27) |
| D9 | A neutral custodian account, created by Katie as herself with MFA. No impersonation. Esther accepts ownership herself. | Approved |
| D10 | Google sign-in (Esther's own Gmail), with email and password as a fallback. | **Approved** |
| D11 | Cinzel instead of Trajan Pro. | Approved |
| D12 | Seeded internal prices; public price visibility off until Esther approves. | Approved |
| D13 | Street address hidden by default; "Senoia, GA" shown publicly. | Approved |
| D14 | Service area: the brief's list, editable. Fayette County and Hampton (from Facebook) available as an option. | **Approved** |
| D15 | Party and photography packages seeded as disabled editable drafts. | Approved (§19, §20) |
| D16 | Two Firebase projects: private business and public website. | **Approved** |
| D17 | Email, call and text inquiries; no public database form before Christmas (deferred entirely). | **Approved** |
| D18 | Images stored in Firestore as size variants, with separate metadata, browser caching and a `MediaStore` abstraction. | Conditionally approved: subject to the P0 spike (quality, caching, storage, bandwidth) |
| D19 | Manual backup download and a **tested** restore; 30-day reminder. | Approved |
| D20 | Basic expenses and income and expense summaries are core Christmas scope. | Approved |
| D21 | Demo as a separate third Firebase project (`sce-demo`). | **Approved** |
| D22 | Cross-project publish: the browser holds no privileged credentials. The website project accepts writes only from allowlisted publisher UIDs. Public fields are whitelisted and shape-validated in rules. An atomic pointer switch allows resumable failure recovery. | **Approved** |
| D23 | A pure-TypeScript financial engine produces "posting plans". Previews show exactly what will be committed. Each command commits in one transaction, with an idempotency key and an audit entry. | **Approved** |
| D24 | Deterministic document IDs for lesson settlements, horse-use credits, board months and care lines, so duplicates are impossible even under concurrent use. | **Approved** |
| D25 | Cash-basis operational reports, with charges and noncash credits shown separately. Not a tax ledger. | **Approved** |
| D26 | Deployment Option A: GitHub Actions with keyless Workload Identity Federation (short-lived tokens, deploy-only roles). Fallback A2: a restricted service-account key stored as an encrypted GitHub secret. Fallback B: Katie deploys locally. No credential in this build environment, the repo or the browser. | **Approved** (Option A preferred; verify it works on Spark) |
| D27 | Christmas scope = the MGR. Stretch goals: gift certificates (higher priority), then scheduled announcements. DF1–DF6 deferred to January; their order is decided after Esther uses the app. | **Approved** |
| D28 | Only the owner settles lessons at Christmas. Staff lesson recording with settlement is designed with the staff UI (DF5). | **Approved** |
| D29 | Party and photography offerings: all packages, prices, add-ons and settings are editable at Christmas. Esther can activate and publish them herself. A basic custom invoice and payments are available for these services. Disabled and unpublished by default. | **Approved** |
| D30 | Internal billing rate and public advertised price are **separate fields**, each with its own versions, not one price with a visibility toggle. | **Approved** |
| D31 | Each posting plan carries the versions of the documents it read. The transaction re-reads them and **aborts with "preview out of date, please review again"** if anything changed. It never silently commits a different result. | **Approved** |
| D32 | Balances that can be consumed (credit lots, board-credit balance, payment unallocated amount, certificate remaining value) are decremented inside the transaction with a version check, so simultaneous use is impossible. | **Approved** |
| D33 | Deterministic IDs include a revision number (for example `lesson_{id}_r{n}`). A correction reverses revision n and posts revision n+1, so duplicates are blocked and legitimate reposting still works. | **Approved** |
| D34 | Board batches track progress per account in `boardRuns/{month}/accounts/{accountId}`; resume skips completed accounts. Late or corrected assignments after finalize produce a **supplemental** run for that account, never an edit to a finalized invoice. | **Approved** |
| D35 | Staff lesson settlement is not enabled unless rules can enforce it safely. Until then, staff record activity and the owner settles it. Christmas is owner-first; staff disabled. | **Approved** |
| D36 | Public read access is scoped to the active publication (pages **and** media). Coming-soon mode serves only a separate minimal `comingSoon` document. Nested fields are validated. The demo project has no publish path at all (no website config is compiled into demo mode). | **Approved** |
| D37 | Offline and trusted devices: persistent Firestore cache **off by default**; it is turned on only for a device the owner marks "trusted". Logout clears caches and the IndexedDB. The demo uses a separate app instance and storage namespace. Switching environment is blocked until pending writes have synced or the owner discards them. | **Approved** |
| D39 | During the build, the private repository `southern-crown-platform` lives under Katie's existing GitHub account. It is transferred to `southerncrownplatform` at handoff; reconfiguration items are listed in `12-handoff-plan.md`. Southern Crown only; no shared code, CI or credentials with other projects. | **Approved** (Dec 12) |
| D40 | Build session runs in its own "Southern Crown Equestrian" cloud environment, not the AREG ONE environment. | Done (Dec 11) |
| D38 | Business-rule defaults Q-B1 to Q-B7 adopted as **provisional, editable** settings, marked unconfirmed in the UI. A manual horse-use adjustment is documented (H4). | **Approved** |
| D41 | Firebase web configs are committed in `packages/config` (they are public client identifiers, not secrets). `measurementId` (Analytics) and `storageBucket` are deliberately omitted. There is **no default project**: every deployment must name one (`.firebaserc` has no default; the workflow and `deploy/deploy.mjs` refuse an unspecified environment). | Done (Dec 12; revised per Katie) |
| D42 | Rules deploys run only from GitHub Actions, manually, from `main`, after the rules tests pass. Each Firebase project trusts only this repository's `main` branch through Workload Identity Federation; the `deployer` service account has deploy-only roles and no keys. | Done (Dec 12); Katie runs the one-time setup |
| D43 | Every engine update stamps `updatedBy`/`updatedAt` and advances `rev` by exactly one, enforced in rules. Credit memos carry an `unappliedCents` balance (revision-checked), like payments. A new credit lot may start partly used (retroactive allocation). Charges may be created already on a draft invoice only when that draft is written in the same command. Invoice settlements can never exceed the total; an invoice with settlements cannot be voided. | Done (Dec 12) |
| D44 | Summary caches (`accountSummaries`, `monthSummaries`) are updated with atomic increments and are not part of stale-preview checks, so unrelated activity never invalidates a preview. They are always recomputable from the source records; tests assert cache = recomputation after every scenario. | Done (Dec 12) |
| D45 | Board correction vs. applied horse-use credit stays a documented limitation for Christmas. The correction preview names the applied credit and, when board would fall below it, offers a suggested manual adjustment that posts as its own audited command. | Approved (Dec 12) |
| D46 | Claude may merge `claude/build` into `main` once GitHub Actions CI passes, without asking each time (Katie, Dec 12). | Approved |
| D47 | Care visits: each line is billed to one payer (an owner account or the farm). A shared cost is entered as two lines (owner share and farm share), which keeps every split explicit and reviewed (C2, E1). Billing owners before the visit, on estimates, is how advance payments are taken; actual amounts then adjust the line by revision (unfinalized) or extra charge / credit memo (finalized), through the same correction helper as board. The provider payment is an expense recorded only when paid. A visit closes ("reconciled") once actuals are entered, owners are billed and the provider is paid; a non-zero difference must be confirmed. Reconciled visits are closed in the rules too. | Done (Dec 12) |
| D48 | Invoice and statement PDFs are generated on the device with jsPDF (MIT, free, loaded only when a PDF is requested) and shared through the phone's own share sheet, or downloaded. No email/SMS service, no server, no cost. Invoices use the frozen snapshot; payments and balance are labelled "as of" the day the PDF is made. Statements follow balance = charges − receipts + refunds − credits, so a statement through today always ends at the account's balance due (tested). Removed (void) charges do not appear. | Done (Dec 12) |
| D49 | Dependency hygiene: production dependencies must show 0 known vulnerabilities in `npm audit --omit=dev`. Upgraded react-router-dom 6 → 7 (open-redirect advisories) and use jsPDF ≥ 4.2.1. | Done (Dec 12) |
| D50 | App hosting on Firebase Hosting (Spark, free). One workflow ("Deploy") requires both an explicit project and what to deploy; "(choose)" refuses. Before deploying, the built bundle must contain only its own project (the business app may also carry the website's public config for Studio; the demo carries neither) and no emulator or sample-data code in the business app. After deploying, live checks confirm the served bundle, security headers (CSP, noindex), robots, the API key's referrer lock and that private collections refuse the public. The public website app is refused until approved. | Done (Dec 12) |
| D51 | Demo sample data is fictional, demo/emulator builds only, refused unless the database carries the `demo` environment marker and is empty, and is written through the real engine commands so all balances are consistent (checked end to end). | Done (Dec 12) |
