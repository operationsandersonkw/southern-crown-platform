# Decision Log

Every approval remains subject to Katie's approval of the revised plan, now that the full brief has been reviewed.

| # | Decision | Status |
|---|---|---|
| D1 | Firebase Spark only. No billing account is ever created or linked. | Approved |
| D2 | No Cloud Storage or Cloud Functions; neither is available on Spark. | Approved (consequence of D1) |
| D3 | No scheduled jobs. Monthly board billing is manual, with a draft review. | Approved |
| D4 | Separate Hosting sites for the public website and the private app. | Approved (delivered through D16) |
| D5 | Roles and permissions live in `users/{uid}` documents that rules check, not custom claims (those need a server). Access is invitation-only. | Proposed |
| D6 | Financial data lives in finance-only collections; rules secure whole documents. | Proposed |
| D7 | Authenticated private preview. The public site shows only published content, gated by site mode. | Approved |
| D8 | Money in integer cents. Finalized invoices are immutable. Corrections are reversals. | Approved (§24, §27) |
| D9 | A neutral custodian account, created by Katie as herself with MFA. No impersonation. Esther accepts ownership herself. | Approved |
| D10 | Google sign-in (Esther's own Gmail), with email and password as a fallback. | Proposed |
| D11 | Cinzel instead of Trajan Pro. | Approved |
| D12 | Seeded internal prices; public price visibility off until Esther approves. | Approved |
| D13 | Street address hidden by default; "Senoia, GA" shown publicly. | Approved |
| D14 | Service area: the brief's list, editable. Fayette County and Hampton (from Facebook) available as an option. | Proposed |
| D15 | Party and photography packages seeded as disabled editable drafts. | Approved (§19, §20) |
| D16 | Two Firebase projects: private business and public website. | **Approved** |
| D17 | Email, call and text inquiries; no public database form before Christmas (deferred entirely). | **Approved** |
| D18 | Images stored in Firestore as size variants, with separate metadata, browser caching and a `MediaStore` abstraction. | Conditionally approved: subject to the P0 spike (quality, caching, storage, bandwidth) |
| D19 | Manual backup download and a **tested** restore; 30-day reminder. | Approved |
| D20 | Basic expenses and income and expense summaries are core Christmas scope. | Approved |
| D21 | Demo as a separate third Firebase project (`sce-demo`). | **Proposed: needs approval** |
| D22 | Cross-project publish: the browser holds no privileged credentials. The website project accepts writes only from allowlisted publisher UIDs. Public fields are whitelisted and shape-validated in rules. An atomic pointer switch allows resumable failure recovery. | **Proposed: needs approval** |
| D23 | A pure-TypeScript financial engine produces "posting plans". Previews show exactly what will be committed. Each command commits in one transaction, with an idempotency key and an audit entry. | Proposed |
| D24 | Deterministic document IDs for lesson settlements, horse-use credits, board months and care lines, so duplicates are impossible even under concurrent use. | Proposed |
| D25 | Cash-basis operational reports, with charges and noncash credits shown separately. Not a tax ledger. | Proposed (§27) |
| D26 | Deploy with a deploy-only service account stored as a build-environment secret, deleted at handoff (Option A), or Katie deploys locally (Option B). | **Needs decision (Q3)** |
| D27 | Christmas scope = the MGR in `05`. Gift certificates are a stretch goal. Deferrals DF1–DF6. | **Needs approval** |
| D28 | Only the owner settles lessons at Christmas. Staff lesson recording with settlement is designed with the staff UI (DF5). | Proposed |
