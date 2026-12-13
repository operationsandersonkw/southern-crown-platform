# Development Roadmap

> **Dec 13:** D58 (horse model), D61 (navigation) and D62 (recurring lessons) approved; Drive storage
> proof of concept approved (D60) and runs alongside assignment A. It reports back before storage is built.
>
> **Revised Dec 12, 2026 after the usability review (docs/14).** There is no hard Christmas deadline:
> quality, usability and security come first. The original phase plan is kept below for history.
> Every finding from the review is tracked by ID in `docs/14-usability-review.md`, and that checklist is
> included in each progress report.

## Current order of work
| Assignment | Scope | Done when |
|---|---|---|
| **A: Website Studio (current)** | Studio editor and preview (stage 1 done) · announcements and testimonials · public site app with holding page · publish/unpublish pipeline built and tested but **switched off** · **storage proof of concept** (D60, demo only, reports back before any commitment) · website image evaluation (docs/15 §6) · website media after both. Quick safety fixes found along the way (e.g. UR-4.4). | T11/T12 pass; the logged-out public URL shows no draft content; site stays unpublished. |
| **B: Usability and Settings overhaul** | Plain-language audit and term map (UR-2) · Settings reorganized into 10 barn-friendly sections with Save, confirmations, unsaved-change warnings, single source per setting (UR-3) · Services I Offer with three plain states · navigation (Horses and Boarding prominent, no duplicates, responsive desktop) (UR-4) · AM/PM and money formatting · invoice status clarity and review/finalize/share flow (UR-6) · **configurable boarding policies** (due day, short months, current vs upcoming month, proration, horse-use limits, late policy) with financial tests (UR-3.7) · working exports and meaningful backup reminders (UR-3.11). | Each UR item verified on the deployed demo (iPhone, Android, desktop) with regression tests. |
| **C: Horses, care and records** | Approved photo/document storage (UR-10) · comprehensive horse profiles (UR-7) · care records and reminders on Today · "enter once" care visits (UR-8) · training/ride logs and photo updates · recurring lessons, lesson type/price selection, trainer assignment (UR-5). | Same acceptance standard; care reminders appear on Today; recurring lessons never charge early. |
| **D: Private boarder portal** | Owner sign-in, shared records, configurable notifications (UR-9). Data model prepared in C (docs/02 §14). | Owners see only what Esther shared; isolation proven in rules tests. |

Standing rules throughout: no real client or financial data until account security (2FA) is complete; no
public website publishing without Esther's approval; $0 recurring cost; no billing without approval;
every deploy goes through tests, bundle isolation and live checks.

---

## Original plan (Dec 11, kept for history)

**Status: APPROVED Dec 11, 2026.** P0 is in progress. Stretch goal priority: gift certificates, then scheduled announcements. Parties and photography are editable, activatable and invoiceable via custom invoices at Christmas (D29). The December 23 target never overrides financial integrity, privacy or security.

## Reality check
- The full brief is roughly **8–10 weeks** of conventional development.
- From approval (assumed Dec 11) to a gift-ready build on Dec 23 there are **13 days**, with Dec 24 as buffer.
- That is achievable only with:
  1. a strict **Minimum Gift-Ready release (MGR)**
  2. the financial engine built and tested **before** any screens
  3. daily deployable builds that Katie can test on Android
  4. module toggles, so anything not passing its acceptance tests ships **disabled, never broken**

Each phase ends with a short report (§35) covering what was completed, what was tested, what is outstanding, decisions and limitations, the next recommendation, and Christmas readiness.

## Minimum Gift-Ready release (must pass its §34 tests by Dec 23)
1. Installable, branded Android PWA. Invitation-only sign-in. Owner role. Staff permission model **and its security tests** (the management UI is JAN).
2. Settings sections: Business Profile, Brand & Appearance, Website, Services & Modules (3 states), Lessons, Boarding, Horse Care, Invoices & Payments, Financial, Data & Backups, Account & Security. Price versions with effective dates.
3. Clients and families, riders, horses (all classifications), and opening balances and credits as of the financial start date.
4. Lessons: quick record, credit consumption, unpaid charges, packages, **retroactive, future-only and custom allocation** with preview, trade credits, auditable corrections. A day and week agenda of scheduled lessons and care visits.
5. Boarding: full, pasture placeholder and custom rates; prorating; add-ons; the idempotent monthly batch with draft review; **horse-use credits** earned, applied, carried forward and reversed.
6. Care: farrier and vet visits, owner care invoices, advance payments, actual amounts, provider payment as an expense, reconciliation.
7. Invoices (PDF and share), payments (partial, multi-invoice, unallocated, advance, refund, correction), consolidated statements (PDF).
8. **Basic expenses** with categories, links and receipt photos. **Income and expense summaries** (monthly and year to date, cash vs charges), receivables, client balances.
9. Exports: Excel with Summary, Income, Expenses, Outstanding Balances, Invoices, Payments, Boarding, Lessons, Lesson Credits, Horse-Use Credits, Reimbursements; CSV; client and horse directory. Backup download and **tested restore**, with a 30-day reminder.
10. Dashboard ("What needs attention today?") and quick actions for enabled modules.
11. Manual inquiry tracker, with conversion to a client.
12. Website: public site with the neutral holding page; Website Studio (structured editor, media library with consent and approval, testimonials and announcements, mobile and desktop preview); owner-authorized cross-project publish and unpublish. **The site remains unpublished.**
13. Welcome screen and persistent setup checklist (§30). The demo environment with the §32 scenarios for in-scope modules.
14. Party and photography packages present as **disabled editable drafts**.

## Christmas stretch (ships only if its tests pass; otherwise it stays disabled until January)
- Gift certificates (§17): sale, unique code, branded PDF, redemption, plus entry of paper certificates already sold.
- Scheduled start and expiry for announcements.

## Proposed deferrals to January (need approval; none are silent)
| # | Item | Why | Christmas workaround |
|---|---|---|---|
| DF1 | Horse shows module (§18) | Optional, lightweight, low frequency in winter | Show fees as custom charges; show costs as expenses linked to a note |
| DF2 | General events workflow (§21) and operational party and photography records (§19, §20) | Pipeline, checklists, estimate vs actual; parties and photography are unapproved proposals anyway | Packages exist as disabled drafts; any one-off booking can be invoiced with custom charges |
| DF3 | Advanced scheduling (§23): recurring lessons, conflict warnings, other item types, ICS | Not needed to record and bill | Day and week agenda of lessons and care visits |
| DF4 | Event-performance report and the Excel Events tab (§28) | Depends on DF2 | — |
| DF5 | Staff management UI (§04) | Staff is disabled initially | Permission model and rules ship and are tested |
| DF6 | Converting an inquiry into an event (§22) | Depends on DF2 | Converting to a client is included |
| — | Public database inquiry form | **Already approved as deferred (D17)** | Email, call and text links |
| — | Custom domain, App Check | Not needed before launch | — |

Target for the deferred items: January 2027 phases J1 (events, parties, photography, inquiry to event), J2 (shows), J3 (scheduling+), J4 (staff UI, extended reports), in an order Esther chooses after using the app.

## Phases and calendar (assumes approval Dec 11)
Phases overlap because the engine work runs alongside the screens. Gates are firm.

| Phase | Dates | Scope | Exit gate |
|---|---|---|---|
| **P0 Foundation** | Dec 11–12 | Katie creates the custodian account and the 3 projects (guided checklist). Repo, CI tests, emulator. Business, website and demo rules with tests. Spikes: (a) real quota behavior and Usage dashboard, (b) image quality, caching and bandwidth on Android, (c) cross-project sign-in and publish from an installed PWA, (d) PDF and Excel on Android. | Rules tests pass (unauthenticated and uninvited users denied, staff without finance denied, only the publisher can write the website). Spike results reported. |
| **P1 Engine** | Dec 12–15 | `packages/domain`: every command and posting plan for lessons, credits, retroactive and trade allocation, horse-use, board batch, care, invoices, payments, allocations, credit memos, refunds, corrections, opening balances, summaries, reconciliation. | **All §34 financial tests (T1–T9) and the correction, concurrency and idempotency tests pass as unit tests**, before any finance screen exists. |
| **P2 Shell & Settings** | Dec 12–14 | Auth and invitations, app shell, design system, PWA, Settings framework, modules and catalog with 3 states and price versions, seeds. | Installs on Android; T10 module disable/enable passes. |
| **P3 Operations** | Dec 14–18 | Accounts and families, riders, horses, lessons with quick record and agenda, packages, retroactive allocation UI, trade credits, board assignments and monthly batch UI, horse-use, care visits. | Recording a lesson takes 2 taps from Today. T1–T7 pass end-to-end on the emulator. |
| **P4 Money** | Dec 16–20 | Invoices and PDF, payments and allocation, statements, expenses, dashboard, summaries, inquiry tracker. | T8; exports reconcile to the ledger; the "Verify balances" tool is clean. |
| **P5 Website** | Dec 17–21 | Site app, Studio, media pipeline, preview, publish and unpublish, holding page. | T11 and T12 (publish authorization) pass; the logged-out public URL shows no draft content. |
| **P6 Readiness** | Dec 20–22 | Reports and Excel, backup and **restore test**, welcome and checklist, demo seed, gift certificates (stretch). | Restore test into a scratch project matches record counts and balances. Demo isolation is verified. |
| **P7 Acceptance** | Dec 22–23 | Full §34 run, Katie's mobile test session (see `09` for which tests need a physical device), desktop check, accessibility audit, Lighthouse, production deploy, handoff kit, printed quick-start card. | Christmas readiness report. |
| Buffer | Dec 24 | — | — |

**Scope checkpoint on Dec 19:** anything at risk is moved behind its module toggle, with your approval, rather than rushed.

## Katie's time needed (device-independent: see `09`)
- **Dec 11:** about 45 minutes, creating the accounts and projects with my checklist.
- **Short Android test sessions:** Dec 15, Dec 18, Dec 21 and Dec 23, about 20–30 minutes each.
- **Approvals:** at each phase report.
