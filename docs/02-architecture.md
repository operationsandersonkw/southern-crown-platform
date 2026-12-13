# Architecture (Revised Dec 10, 2026, against the full brief)

## 1. Stack
React 18, TypeScript (strict), Vite, React Router, Firebase JS SDK (Auth and Firestore), `vite-plugin-pwa`, `pdf-lib`, SheetJS CE (from the official cdn.sheetjs.com tarball, lazy-loaded), Zod for schemas, Vitest, `@firebase/rules-unit-testing` with the emulators, and Playwright for end-to-end tests. Fonts (Cinzel, Cormorant Garamond, Lato) are self-hosted. All of these are free; none carries a recurring cost.

## 2. Firebase projects (D16 approved; demo project proposed as D21)

| Project | Contents | Hosting site | Public access |
|---|---|---|---|
| **sce-business** | All business data, settings, website **drafts**, the private media library, audit log | Admin PWA | None |
| **sce-website** | Site mode, published content, published media, publisher allowlist | Public website | Read of published content only |
| **sce-demo** *(proposed D21)* | Same schema as business, fictional data only | None (the admin PWA switches to it) | None |

All three are on Spark with no billing account. They are owned by the custodian account during the build and transferred per `12-handoff-plan.md`.

## 3. Authentication and authorization (business project)

**Sign-in and invitation**
- Google sign-in (Esther uses Gmail). Email and password is a fallback.
- **Invitation-only.** Firebase Auth lets any Google user sign in, but rules deny everything unless an `invitations/{email}` doc matches `request.auth.token.email` with `email_verified`.
- On that first sign-in, the user creates their own `users/{uid}` doc, and rules allow it **only** with the invited role and permissions.

**Roles and permissions**
- Roles: `owner`, or `staff` (disabled until enabled).
- Permission flags: `finance`, `lessons`, `horses`, `care`, `website`, `publish`, `inquiries`, `events`, `exports`, `settings`, `users`.
- Owners implicitly hold all of them, and only an owner can grant `publish`, `finance` or `users`.

**How the rules enforce it**
- Rules secure whole documents, so financial data lives in finance-only collections (see `03`). Operational docs (lessons, horses, care notes) carry no money.
- Financial records are **create-only**: corrections are new reversal docs. Finalized invoices are immutable apart from `void` fields and the cached paid total.
- Every financial command writes an `auditLog` entry and a `commands/{id}` idempotency doc in the same transaction (see `04` §0).

**Testing**
- The rules test suite (emulator) covers each role and each collection: unauthenticated, signed in but not invited, staff without finance, staff with finance, and owner. It runs before every deploy.

## 4. Cross-project publishing (§04, §09, and your requirement 1)

**Principle:** the browser holds **no privileged credentials**. Each project trusts only its own Firebase Auth and its own rules.

1. **Authorization in the business project.** Only users with `publish` (owner by default) can create a `publications/{id}` request. It records the exact set of pages, sections and media being published, a diff summary, and who approved it.
   - Rules require every included media item to be `approvedByOwner == true`, with photographer permission `granted` and, if it contains minors, parent consent `granted`.
2. **Authorization in the website project.** Esther signs in to the website project's own Auth with the same Google account; on Android this is one extra tap the first time, then it is remembered.
   - Website rules accept writes **only** from a UID listed in `publishers/{uid}`. That list is set once at setup by the console owner; the app cannot write it.
   - Website rules check **field shape** for every public collection: `keys().hasOnly([...])`, types and size limits. Even a bug cannot copy a private field, such as a client name or a price marked hidden, into a public document.
3. **Data path.** The admin app builds the public payload from a **whitelist projection**: only fields marked public in the shared Zod schemas, and only items whose state is `public`. It writes the payload to the website project.
4. **Atomic switch and failure recovery.**
   - Media variants are uploaded first under version-addressed IDs, so retrying is safe.
   - Pages are written under `publications/{pubId}/…`.
   - A final single write flips `site/current.publicationId`.
   - If anything fails, the previous publication stays live and the request is marked `failed` and can be resumed.
   - Unreferenced old media is cleaned up after a successful publish.
5. **Modes and unpublish.**
   - Site modes are `private` (the default), `coming_soon` and `published`.
   - Unpublish flips the mode to `private` first, which hides content immediately because rules gate public reads on the mode. It then deletes the published content, so it is genuinely removed.
6. **Preview.** The preview renders drafts **inside the business project**, using the exact same site components (shared package), in mobile and desktop frames. Drafts never exist in the public project.

## 5. Public website
- **Navigation:** Home · About · Riding Program · Boarding · Experiences (hidden until approved) · Contact.
- **Content sources:**
  - The site reads `site/current`, then one page doc per page viewed, then images through `MediaStore` (D18).
  - Image variants are cached in the browser by `id@version`.
  - Code and fonts come from Hosting.
- **Before launch:** a neutral holding page, plus an `X-Robots-Tag: noindex` header and a disallowing `robots.txt`. Both are removed by a documented launch step.
- **Inquiries (D17):**
  - `mailto:` links with a prefilled subject and body, tap-to-call and tap-to-text.
  - **No database form is built.** It is documented as a future enhancement in `07`.
- **Custom domain:** added later in Hosting settings, with no rebuild.

## 6. Admin PWA (Android-first)
- **Navigation:** a bottom bar adapted to enabled modules: Today · Clients · Horses · Money · More.
  - A floating `+` holds the quick actions from §10, filtered by enabled modules and permissions.
- **Input:**
  - Touch targets of at least 48 px.
  - Pickers and recent items instead of typing.
  - Search across clients, riders and horses from a locally cached index.
- **Brand:**
  - Cream backgrounds, navy navigation, green accents, WCAG AA contrast.
  - Logo, monogram, colors, fonts and invoice branding are editable in Settings.
  - Esther's original crest can be chosen as the primary logo.
- **Offline:**
  - Operational records (notes, care notes, scheduled lessons) can be created offline and sync later.
  - **Financial commands need a connection,** because Firestore transactions don't run offline. The UI says so clearly rather than failing silently.

## 7. Demo environment (§32): proposed D21
**Recommended: a separate `sce-demo` Firebase project.**
- The admin app has an "Explore demo" switch that re-initializes the app against the demo project.
- A persistent "DEMO: fictional data" banner and an obvious **Exit demo** button.
- "Reset demo" reseeds it.
- Production data and reports can never contain demo records, because they sit in a different database.
- **Alternative:** an in-browser demo with a local data adapter. It needs no third project, but it is more code and less faithful to real behavior.

## 8. Code structure
```
apps/admin        Admin PWA
apps/site         Public site shell
packages/domain   Pure-TS financial engine and business rules (no Firebase imports; heavily unit-tested)
packages/data     Firestore repositories; runs engine "posting plans" in transactions
packages/schema   Zod schemas, including the public-field whitelist shared with website rules tests
packages/site-ui  Site page/section components (used by the site and the admin preview)
packages/ui       Brand tokens and app components
rules/            business.rules, website.rules, demo.rules + tests
```
**Engine pattern:**
- Every financial action is a *command* (for example `completeLesson` or `runBoardBatch`).
- The engine turns it into a **posting plan**: the exact documents to create.
- The UI shows that plan as the **preview**. Retroactive allocation, the board batch and corrections all preview exactly what will be written.
- `packages/data` commits the plan in one Firestore transaction (at most 500 writes; batches split by account if needed).
- **Preview equals result.**

## 9. Quotas and capacity
See `11-technical-evaluations.md` §1. All capacity figures are **estimates, not guarantees**. Phase 0 verifies the actual behavior on the real projects.

Because business and website are separate projects, a website traffic problem cannot affect Esther's business app (D16).

## 10. Deployment (decision needed: Q3 in `08`)
**Option A (recommended).** Deploy from the build environment with the Firebase CLI using a **deploy-only service account** created by the custodian.
- Roles: Hosting Admin, Firebase Rules Admin, Cloud Datastore Index Admin.
- It is stored only as a build-environment secret, never in the browser or the repo, and is **deleted at handoff**.

**Option B.** Katie runs `firebase deploy` on her own computer, following scripted steps.

The Firebase APIs are reachable from this environment.

## 11. Safeguards added Dec 11 (D31 to D37)
- **Limits of cross-project enforcement.** The website project's rules **cannot read or verify documents in the business project.** Consent, approval and placeholder checks are enforced by the **business** project's rules on the `publications` request, and by the admin app's whitelist projection. The website project independently enforces only:
  - who may write (the publisher allowlist)
  - the shape, types, sizes and nesting of public documents
  - that reads are scoped to the active publication

  A compromised publisher account could therefore publish unapproved material. This is mitigated by owner-only publish rights, MFA on the owner account, and the publication history.
- **Unpublish** blocks further public reads immediately (rules check the active publication). Content already downloaded or cached by visitors, search engines or archives **cannot be recalled remotely.**
- **Coming soon** serves only a separate `comingSoon` document (logo, short message, contact links), never page content.
- **Demo** builds have no website configuration and no publish code path.
- **Offline and trusted devices:** see D37.
- **Rules testing** covers direct SDK access with malformed, oversized, wrongly-typed, unauthorized and replayed writes, not just UI flows.

**Keyless sign-in restricted to `main` (verified Dec 13).** In all three projects, the GitHub sign-in pool's
condition accepts only this repository's `main` branch. A probe workflow on another branch was refused
by Google in each project ("rejected by the attribute condition"). The condition applies before any
identity is used, so it covers `deployer` and the demo's `demo-janitor` alike. The workflows also refuse
to run anywhere but `main`.

## 12. Design system (approved Dec 12, 2026)
The approved previews in `design/previews/` are the design system reference. There is no further mockup round; adjustments happen in the working app.

**Dashboard**
- Keep the navy, cream, green and gold balance and the current hierarchy.
- A **Complete** action on every scheduled lesson row (one tap opens the settlement preview, a second tap confirms).
- Every alert and client name links to the record or action.
- Time-sensitive greeting: morning before 12:00, afternoon before 17:00, evening after.
- Fixed bottom navigation: Today · Clients · + · Horses · Money · More.

**Invoice**
- The box is titled "Remaining Lesson Credits", with an "as of" date.
- Each line keeps its original service date, including earlier unpaid charges.
- Payment instructions show **only confirmed methods**; unconfirmed ones are never printed.
- Download, print, and native share (Web Share API with a PDF file, falling back to download).

**Website**
- The layout is the foundation. Final visual approval comes after real photos and logo assets arrive.
- Tone: warm, personal and equestrian, not corporate.
- Board availability can be edited or removed entirely.
- Every page, section and service has a Settings toggle.
- Placeholders stay clearly marked until real content is approved.

## 13. Storage for photos and documents (UR-10): proof of concept approved (D60)
See `docs/15-storage-options.md`. Files are always reached through a provider-neutral layer: a
`FileRef` (`{ provider, providerId, mime, bytes, width?, height?, thumb? }`) in Firestore and a `FileStore`
interface in the app (`upload`, `open`, `thumbnail`, `remove`). Screens never call Drive directly, so a
different secure access method (§5 of docs/15) can replace or sit beside Drive later without changing
horse, care or portal records. Earlier recommendation: Recommended: private photos and documents in the business's own
Google Drive (custodian account, `drive.file` scope, restricted files, metadata only in Firestore).
Approved public website photos as small optimized images in the separate website project. Firebase
Storage would need the Blaze plan, so it is excluded unless billing is approved.

## 14. Horse records, ownership and sharing (D58, approved Dec 13)
Decided now so that horse profiles (assignment C) are built in a portal-ready way:
- **Horse access records**: `horseAccess/{horseId}_{accountId}` with role `owner | co_owner | lessee | authorized`, start/end dates, and an optional emergency contact. A family account can relate to many horses, and a horse can relate to several accounts. Billing ownership (`horses.ownerAccountId`) stays as it is for board and care.
- **Every horse record carries `sharing: 'barn' | 'owner'`, default `'barn'`.** This covers care entries, documents, photos, ride logs and progress notes. Nothing becomes owner-visible unless Esther sets it, item by item or through the four-step "share an update" flow. Public visibility is a separate concept that only website media has, and it always needs owner approval and consent.
- **Future portal users**: `portalUsers/{uid}` links a verified sign-in to account IDs, created only by an owner's invitation. Rules will grant portal users read access **only** to records with `sharing == 'owner'` for horses where an active `horseAccess` exists for one of their accounts, and to their own invoices and payments. They get no write access to business records. Rules tests for this boundary are written when the portal is built.
- **One record, many uses (UR-8)**: a care visit remains the single source. Its lines link to the horse, which shows it as care history. Its final cost drives optional client charges through the existing audited engine. Its "next due" creates a reminder, and attachments reference stored files by ID. Each connected action keeps its own confirmation.

## 15. Lesson series (D62, approved Dec 13; assignment C)
`lessonSeries/{id}` (rider, horse, type, weekday/time, start/end, trainer) generates **scheduled**
lessons only for a short rolling window, with deterministic IDs (`{seriesId}_{date}`), so they are
never duplicated. Changing or cancelling one occurrence edits that lesson only. Money moves only when a
lesson is completed, through the existing engine, so a series can never charge or use credits in advance.
`trainerId` on lessons and series supports assistant trainers later.
- **Change one occurrence:** edits that lesson only and marks it `seriesException: true`, so regeneration never overwrites it.
- **Change this and future occurrences:** ends the current series the day before and starts a new series (linked by `previousSeriesId`) with the new details. Only *scheduled*, non-exception lessons from that date on are replaced.
- **End the series:** sets its end date and removes scheduled lessons after it.
- **Never touched:** completed, cancelled-with-fee or no-show lessons, and every charge, credit, invoice and payment. The rules refuse series writes that would change a completed lesson. Tests cover each case.

## 16. Navigation (D61, approved Dec 13; assignment B)
Phone bottom bar, five slots: **Today · Lessons · Clients · Horses · Money**. Boarding becomes a tab
inside Horses (Board & billing) and a Today attention item. "More" moves to a menu button in the top
bar (Settings, Website Studio, Expenses, Data & Backups). On wider screens a side navigation shows
everything at once, and pages use a two-column layout (UR-4.3). To be validated with screenshots at
the start of assignment B. Boarding alerts and quick actions stay on Today. Settings and More stay one tap
away (top-bar menu on phones, always visible in the desktop side navigation).
