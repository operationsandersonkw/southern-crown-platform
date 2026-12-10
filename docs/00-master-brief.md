# Southern Crown Equestrian — Master Development Brief

Consolidated 36-section specification, December 10, 2026. This is the governing requirements document; reconcile it against existing project documentation before coding. Includes subsequent architecture decisions D16 and D17. Research report and selected Equestrian Heritage brand board are companion materials.

## 01. Project overview
Christmas gift for Esther, owner/trainer of Southern Crown Equestrian, Senoia GA: professional public website plus private mobile-first business management platform. Reduce paperwork, track clients, horses, lesson credits, board, invoices, payments and expenses. No mandatory recurring costs. Entirely independent of ONE and Anderson Real Estate Group. Gift-ready by Christmas 2026; public launch only after Esther approves.

## 02. Development approach
Read all 36 sections and companion materials. Before coding, reconcile requirements, architecture, schema, financial rules, security, roadmap, decision log, limitations, open questions, testing and handoff documentation. Present revised architecture and scope for approval. Build in tested phases. Unknown details become editable unpublished placeholders, not invented facts. No silent deferrals or changes to business rules.

## 03. Technical requirements
React, TypeScript, Vite, Firebase Auth, Firestore, Hosting, Android-first installable PWA, client-side PDF and Excel/CSV generation. Firebase Spark only; no billing, Blaze, paid APIs, SMS, email or payment processors without explicit approval. D16 approved: two separate Firebase projects, private business and public website; independent quotas and data. Temporary Firebase hosting addresses, custom domains later. Verify actual quotas and behavior against project before reliance; not all reset daily. Mobile large touch targets, fast search, minimal typing, responsive desktop. No paid scheduled jobs. Compressed Firestore images conditionally approved: separate metadata and size records, client-side resizing (480/1200/2000px proposed), each below document limit, bounded uploads/library, tested persistent caching, quality, bandwidth and migration abstraction. Proposed 250 public images and 30MB source upload cap subject to tests. Visitor estimates not guarantees.

## 04. Security, privacy and ownership
Backend rules deny private records to public users; route guards alone insufficient. Private authenticated preview; public neutral holding page before launch, coming soon/publish/unpublish controls. Public project contains only explicitly approved fields/media. Cross-project publishing requires explicit owner authorization, independently enforced permissions, no privileged credentials in browser; validate publication and failure recovery. Owner full access; optional staff roles with independently restricted finances, disabled initially. Invitation-only authentication. No client login initially. Dedicated neutral build account created by Katie as herself, MFA; no impersonation or accepting terms for Esther. Private repository and both projects transferred via Esther accepting ownership herself; remove build access last. Document handoff. No personal or company infrastructure dependency.

## 05. Business profile
Southern Crown Equestrian (alternate Southern Crown Equestrian Center), Esther Jane (surname/legal entity unconfirmed), 1010 Gray Girls Road, Senoia GA 30276, (706) 765-8860, scequestriancenter@gmail.com, https://www.facebook.com/SouthernCrownEquestrianCenter. Service area Senoia, Newnan, Peachtree City, Coweta and surroundings. Address private by default; public Senoia GA. New barn, larger-than-usual stalls, grass arena, additional arena under development, two full-board openings as of Dec 10 (editable, not perpetual). Beginner through advanced hunter/jumper, family-oriented, showing optional, group and parent-child opportunities, gift certificates. Never use old facility claims (40 acres, covered arena, trails etc.).

## 06. Brand identity
Equestrian Heritage board; navy #0F2347, hunter green #3B553F, taupe #B8A892, cream #F7F3EA, gold #C9A463. Free Cinzel instead of Trajan Pro, Cormorant Garamond headings, Lato body/UI. Boutique hunter-jumper, understated luxury, editorial real photography, warm professional timeless. Avoid western/rustic, cartoon horses, excessive gold/ornament, childish or party-first identity. Private app clean cream backgrounds, navy navigation, green accents, accessible contrast. Editable primary/secondary logos, monogram, favicon, app icon, colors, fonts, invoice branding and imagery. Temporary wordmark; Esther can retain original crest she designed. New logo is an option, not imposed.

## 07. Foundational configuration
All business-specific prices, services, packages, discounts, fees, payment methods, billing rules, website content, images, availability, policies, categories and optional modules configurable in Settings. Three service states: disabled, internal only, public+internal. Same controls for packages, add-ons, pages, sections, galleries, announcements, modules and price visibility. Disabled hides new use/navigation but preserves existing bookings, obligations and historical records; re-enable without coding. Historical snapshots of prices, descriptions, discounts, rules, business details and invoices; effective dates as appropriate. No retroactive repricing.

## 08. Public website
Navigation Home, About, Riding Program, Boarding, Experiences, Contact; hide unpublished/disabled content. Home: hero, introduction, inquiries, riding/boarding, availability, facility, trainer, optional experiences, approved testimonials, contact/social. Editable headline: Building confident riders. Developing exceptional partnerships. Supporting copy: A family-oriented hunter-jumper program in Senoia, Georgia, welcoming riders from their first lesson to the competition ring. About: biography, philosophy, experience, accomplishments, history, staff, approved photos; no invented credentials. Riding: lessons, training, group/parent-child, shows, gift certificates, optional camps/clinics; no invented duration/age/fees. Boarding: new barn, oversized stalls, grass arena, growing facility, openings, full/pasture options; editable stall dimensions, turnout, feeding, care, tack/wash, parking, arena, amenities, inclusions, rates, availability count/general/hidden, waitlist. Experiences secondary and unpublished until approved. Contact: phone/email/Facebook, location, optional address/directions/hours. D17 approved: email inquiry links with prefilled subject/body, tap-to-call/text; no public database form before Christmas, defer building it. No instant booking or payment processing. Manual inquiry tracking privately.

## 09. Website Studio
Structured editor, not drag/drop: text/headlines, images, service descriptions, rates and visibility, availability, announcements, testimonials, sections, navigation, contacts, drafts, desktop/mobile preview, publish/unpublish. Separate draft and published records. Media categories, alt text, credits, photographer permission, parent consent and owner approval before publishing; optimize images. No Facebook image automatically approved, no stock/generated/old facility represented as actual property. Marked placeholders privately. Announcements with optional start/expiry: openings, certificates, camps, shows, improvements, closures, custom.

## 10. Private dashboard
What needs attention today? Quick actions: lesson, package, payment, invoice, expense, client, horse, horse use, horse care, inquiry. Adapt to enabled modules. Today's activities, outstanding balances, board due, overdue invoices, recent payments, care appointments, low credits, inquiries, events, openings, monthly income/expenses. Actionable links, not chart overload.

## 11. Client management
Individual/family accounts, multiple riders/horses/contacts, shared packages and balances. Contact/billing, riders, horses, optional emergency contact, notes, lessons, packages, payments, invoices, balances, boarding, care/show charges, events, statements. Active/inactive/archived/prospective; preserve history. Opening unpaid balances, lesson/trade/board credits, outstanding invoices and notes without reconstructing 2026. Suggested financial start Jan 1 2027 editable; opening balances not new revenue. Minimize personal data.

## 12. Horse management
Directory linked to clients and lessons. Multiple classifications: privately owned, farm-owned, leased, lesson horse, pony, custom. Name, owner, basic ID, boarding type/status/rate, lesson-use and credit eligibility/rate, care notes/history (farrier/vet/dental), usage, active/inactive/archive. Optional fields, quick creation.

## 13. Lesson management
Editable single $75/1, four $240/4, eight $440/8; additional types/packages/group/training/individual rates. No assumed duration. Quick record client/rider, horse, type, date, notes. Completed lesson consumes eligible credit; otherwise creates actual outstanding charge at rate, not merely negative credits. Evaluate horse-use credit. Completed/canceled/rescheduled; cancellation charges only configured policy. Shared family or individual packages. When package purchased after unpaid lessons, choose retroactive eligible lessons, future only, or custom split; preview financial effect, adjust charges without double counting, preserve original history. Trade credits quantity/date/description/optional value/notes, noncash, same allocation flexibility. Correct dates/riders/horses/allocations/duplicates with auditable reversals for financial effects.

## 14. Boarding
Full $750/month enabled; pasture $500 placeholder pending confirmation; custom individual rate internal. Multiple horses, types, individual rates/discounts, start/end, midmonth changes, prorating, recurring add-ons. Due last calendar day; configurable service-month convention (current vs upcoming, confirm with Esther). Suggested prorate actual calendar days. Monthly action select month, draft charges, rates/prorating/credits, review/adjust, finalize, PDFs; idempotent no duplicate monthly charges. Late fees default disabled/$0.

## 15. Horse-use compensation
$10 per eligible completed lesson use of privately owned horse, configurable globally/per horse. Automatic credit tied to lesson, horse and owner; standalone manual usage; prevent duplicates. Initial policy board-only, cannot reduce monthly board below zero, excess carries forward, no automatic offset of care/unrelated charges. Noncash. History earned/applied/carried/adjusted/reversed; reverse on corrected/canceled lesson. Configurable policies.

## 16. Farrier, veterinary and horse care
Reusable categories farrier/vet/dental/custom. Schedule visit, select horses/services, estimated costs, separate owner invoices, advance payments, actual services/charges, adjust estimates, record actual provider payment, reconcile. No cash expense until provider paid. Farm-owned operating expenses vs client-reimbursable/shared costs; holding/handling fees default $0/disabled. Standalone farrier-only invoices, not forced into board. Essential core workflow.

## 17. Gift certificates
Optional module: unique ID, purchaser, recipient, date, monetary value or lesson quantity, payment, redemption history, remaining value/status/terms, branded printable PDF. Redeem to credits or service balance; no duplicate redemption or second cash receipt. No expiration/forfeiture without owner approval and applicable requirements review.

## 18. Horse shows
Optional lightweight module: show/venue/dates, riders/horses, coaching/entry/stall/transport fees, shared and individual expenses, invoices/payments/notes, estimated vs actual. Manual or configurable shared allocations, review before finalizing; no automatic unconfirmed division.

## 19. Birthday parties
Editable unpublished disabled proposals. Pony Party $350, 2h, up to 12 children, one-hour supervised rides, grooming, designated space, parent-led food/cake/decor, 30min setup; extra child $20, max 15 subject to safety. Enchanted Pony Party $525, 2.5h, up to 12, rides, magical white pony horse-safe styling, horseshoe painting/take-home, photo opportunities, space/setup; extra child $25, max 15 subject to safety. Two white ponies available in principle, suitability/availability not assumed. No owned tables/chairs/bounce house. Optional vendor rentals cost+25%; food/decor procurement retail+30%+$25 proposed; custom extras/time. Proposed 50% deposit, editable cancellation/weather. Approval only; checklist staffing, pony suitability, helmets, waivers, insurance, weather, capacity, vendors, bounce house separation. No unconfirmed facility/insurance claims.

## 20. Photography rentals
Photographers bring clients; Southern Crown supplies property and supervised pony/horse, not photography. Editable unpublished disabled proposals: Southern Crown Setting $75/hour property only; Equestrian Experience $150/hour property+one horse/pony+handler; Mini Session Collection $275/2h multiple consecutive sessions, property+one pony+handler. Add-ons extra time $75/hour (review horse staffing/rate), extra horse/pony $50/hour subject to staffing, seasonal styling $35, unicorn styling $50, custom quote. No unsupervised access. Record photographer, date/time/duration, client/session count, package/add-ons, horse/handler, quote/deposit/balance/expenses, insurance/waiver checklist, status/notes. Approval required.

## 21. General events
Shared foundation for parties, photography, camps, clinics, custom. Inquiry, quote, awaiting approval/deposit, confirmed, completed, canceled. Date/time/client/package/headcount/add-ons/discounts/estimated and actual costs/deposit/balance/invoice/notes/checklist. Actual cash revenue and expenses for event performance; distinguish estimates.

## 22. Inquiry management
Simple manual prospective-client tracker, not full CRM. Name/contact/type/date/source/service/notes/follow-up/assignee/status. New/contacted/awaiting response/visit scheduled/quote provided/converted/closed. Convert to client/event without retyping; unresolved on dashboard. Categories follow enabled services. Public email/call/text initially (D17).

## 23. Scheduling
Lightweight calendar lessons, care, shows, parties, photography, camps, visits, custom; optional recurring lessons, horse/rider assignments, conflict warnings for horse/trainer/facility. Scheduled lesson not completed or charged until confirmed or approved cancellation policy. ICS/external integration optional, not launch dependency.

## 24. Invoicing
Integrated charges from board, lessons/packages, care, shows, parties, photography, certificates, custom. Unique number, client, billing/due date, service period, line items/quantity/rate/discount/credits/payments/balance/notes/instructions/branding. Draft/unpaid/partial/paid/overdue/void. Multiple items/payments, partial, adjustments, custom charges, credits. Branded downloadable printable PDF and device sharing; no paid email. Finalized snapshots immutable; corrections auditable. No duplicate data entry.

## 25. Client account statements
Account summary outstanding balance, unpaid invoices, lesson/trade/board credits, recent payments, upcoming charges, care charges. Branded consolidated PDF by date range: opening, charges, payments, credits, adjustments, closing. Distinguish monetary balance from lesson credits; explain why amount owed.

## 26. Payments
Manual recording only. Venmo/cash/check confirmed; bank transfer/other configurable; Zelle pending approval. Client/date/amount/method/reference/invoice allocations/notes. Partial, combined, multi-invoice, unallocated, advance, deposits, refunds, corrections. Invoice not cash; allocating existing payment not new income. No bank credentials/card data.

## 27. Financial management
Simple QuickBooks-style operational ledger, not full accounting/tax substitute. Income, expenses, receivables, client balances, unpaid invoices, package balances, board credits, reimbursements, event performance, monthly/annual summaries. Editable income categories board, lessons/packages, training, shows, parties, photography, camps, certificates, care reimbursements, other. Expense categories feed/hay/bedding/farrier/vet/dental/supplies/maintenance/equipment/utilities/insurance/transport/shows/event supplies/vendor rentals/staffing/other. Expense date paid/vendor/category/amount/method/description/linked horse/client/show/event/reimbursable/notes. Separate charges, invoices, cash receipts/expenses, credits, refunds, reimbursements, noncash and opening balances. Package receipt once, redemption no new cash; reimbursement receipt and provider expense separate; board credit noncash; unpaid invoice receivable; trade noncash; certificate redemption not new cash. Integer cents, atomic multi-record writes where possible, auditability. Basic expenses and financial summaries core Christmas scope, not automatically deferred.

## 28. Reports and exports
Date filters; monthly income/expenses/net cash, receivables, revenue/expense categories, client balances, board income, lesson activity/package balances, horse-use credits, reimbursements, event performance, annual summary. Distinguish cash vs charges/unused credits. Excel tabs Summary, Income, Expenses, Outstanding Balances, Invoices, Payments, Boarding, Lessons, Lesson Credits, Horse-Use Credits, Reimbursements, Events. CSV, PDF statements/invoices, client/horse directory, full data backup. Manual backup download and tested restore, proposed 30-day reminder; document recovery, not just export.

## 29. Settings
Central mobile-friendly settings: Business Profile (legal/display name, address, phone/email/social/hours/visibility); Brand & Appearance (logos/colors/fonts/icon/invoices); Website (pages/sections/drafts/published/media/navigation/announcements/testimonials); Services & Modules (states); Lessons (types/rates/packages/credits/trade/cancellation); Boarding (types/rates/dates/month convention/prorating/credits/late fees/overrides); Horse Care (categories/types/rates/holding/reimbursement); Events (packages/add-ons/rates/deposits/limits/policies/checklists); Gift Certificates (types/values/redemption/terms); Invoices & Payments (numbering/methods/instructions/due dates/discounts/fees); Financial (categories/start date/report preferences); Data & Backups (exports/restore); Account & Security (users/roles/permissions). Explain financially significant changes.

## 30. First-time owner experience
Warm welcome: Welcome, Esther! Your new Southern Crown business management platform is ready. Everything has been designed to help you spend less time managing paperwork and more time doing what you love. Persistent checklist, progress, skip/return, no forced wizard: business info, branding, bio, lesson pricing, boarding, facility, photos, optional services, party/photo packages, payment methods, clients/horses, opening balances/credits, preview and approve publication. Separate essential financial setup from optional website enhancements. Never auto-publish on completion.

## 31. Unknown information
Unconfirmed legal name/entity, surname, credentials/years, staff, stall count/dimensions, board inclusions, arena specifications/completion, lesson duration/min age/group/training/show rates, pasture details, event/photo insurance, permissions/testimonials/sponsors. Fields editable, do not invent or publish. Katie's current facility corrections supersede historical ads. Research report is supporting evidence, not permission to publish. Photos and logo assets pending; not blockers.

## 32. Demo data
Clearly isolated fictional demo mode/environment: family sharing package, private boarded horse, $10 usage credit, unpaid lesson, retroactive package, trade credit, board invoice, farrier reimbursement, partial payment, statement, certificate, proposed party, photography inquiry, monthly reporting. Obvious exit; no demo data in production ledger/reports; clean production start.

## 33. Development phases
Proposed: 0 architecture/schema/security/financial model/roadmap; 1 auth/roles/navigation/design/mobile/settings/service states/PWA; 2 website/studio/drafts/private preview/publish/media; 3 clients/families/horses/lessons/packages/trade/horse-use/board; 4 ledger/invoices/payments/board batch/statements/expenses/care/reconciliation; 5 certificates/inquiries/scheduling/shows/events; 6 reports/exports/backups/welcome/demo; 7 functional/financial/security/Android/desktop/accessibility/quota tests/deploy/handoff. Financial schema before operational writes. Refine sequence and Christmas scope after full review. Prioritize reliable core; advanced events/shows/scheduling/reporting may be deferred only with approval. Basic expense recording, income summaries, farrier, statements, Website Studio and universal controls must be evaluated as core. Public launch after owner approval. No application code until revised plan approved.

## 34. Acceptance tests
- Eight lessons $440 paid: 8 credits, one completion leaves 7, cash stays $440.
- No-credit $75 lesson: receivable +$75, cash unchanged, history recorded.
- Retroactive package: previous/future/custom, eligible charges adjusted, no duplicate revenue, correct remaining credits.
- Three eligible uses: $30 board credit, traceable, no cash.
- $750 board less $30 = $720; rerun billing no duplicates.
- Excess credits: board floor zero, remainder carried.
- $200 farrier invoice creates receivable; client receipt $200; expense only when provider actually paid.
- $300 paid against $750 leaves $450 partial.
- Package rate $440 to $480 affects new purchases only.
- Disable photography: no new options/public page, existing history accessible.
- Draft changes private; authenticated preview; explicit publish updates public site; unpublish removes public content.
- Unauthenticated direct private access denied; unauthorized staff financial access denied; only authorized owner can publish across projects.
- Demo isolation; exports reconcile to ledger; tested backup restoration.
- Test Android PWA, image limits/caching/bandwidth, quota behavior, accessibility and financial corrections/concurrent duplicate prevention.

## 35. Communication expectations
Raise security, financial inconsistencies, complexity, better approaches, free-tier limitations, performance and conflicts. No silent business-rule changes. Each phase report completed, tested, outstanding, decisions/limitations, next recommendation, Christmas readiness. Maintain master requirements and decision log.

## 36. Final success criteria and first assignment
Gift-ready: Esther opens branded Android app, explores professional private website preview, manages clients/horses, records lessons quickly, tracks purchased/trade credits, board/horse-use credits, invoices/payments/expenses, balances/statements, care reimbursements, exports, optional opportunities and editable settings/module controls. She approves publication when ready. Technology adapts to her business.

**First assignment:** confirm receipt and review of all 36 sections. Reconcile existing docs 01–08, 10 and 11; return understanding, recommended architecture, database/financial model, security/auth and cross-project publishing, verified free-tier feasibility, media and email inquiry approach, refined phases, complexity/Christmas risks, minimum gift-ready release, necessary questions. D16 two projects and D17 email inquiries approved; defer public form entirely. Dedicated account and manual backup/restore approved in principle; photo architecture conditional on tests. Do not create accounts or begin application code without Katie's approval of revised plan. Explicitly identify any proposed deferrals and obtain approval.
