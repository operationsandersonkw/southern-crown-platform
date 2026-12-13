# Usability Review: Approved Requirements and Status Checklist

Source: independent usability review of the live demo by Penelope, approved by Katie (Dec 12, 2026).
Every finding has an ID. **Each progress report includes this table.** A finding is marked
**Done** only after the deployed experience has been tested: iPhone, Android and desktop, saves
confirmed, settings kept after reload, money correct, history preserved, permissions held, visitor
demo isolated, loading fast, and the wording plain. Working code alone is not enough.

Status key: ⬜ Not started · 🟨 In progress / partial · ✅ Done (deployed + verified) · 📐 Design decided, build later

Assignment key: **A** = current (Website Studio) · **B** = next (usability + Settings) · **C** = subsequent (horses, care, storage, scheduling) · **D** = future (boarder portal)

## 1. Preserve what works
| ID | Requirement | Asg | Status | Notes |
|---|---|---|---|---|
| UR-1.1 | Keep Today dashboard, quick actions, attention checklist, barn expense categories, financial safety explanations | all | ✅ | Regression-tested by the end-to-end suite |
| UR-1.2 | Keep black, antique gold, ivory, taupe branding | all | ✅ | D54 |
| UR-1.3 | Secondary color stays unconfirmed until Esther picks hunter green or navy | all | ✅ | Neutral placeholder, marked unconfirmed |

## 2. Platform-wide plain language
| ID | Requirement | Asg | Status | Notes |
|---|---|---|---|---|
| UR-2.1 | Audit for raw developer terms and config values | B | ✅ | Settings, Services, Money, Lessons, Horses and Today rewritten in plain words; raw keys no longer shown |
| UR-2.2 | Explain or replace accounting jargon | B | ✅ | "Reconcile" → "Close visit", "Opening balance" → "Starting balance", "supplemental" and status codes replaced with plain words; invoice statuses already plain (Draft, Unpaid, Partly paid, Overdue, Paid, Voided) |
| UR-2.3 | Remove internal development notes ("please confirm", "Proposal for Esther to review", "Christmas stretch goal", "engine") | B | ✅ | Removed: "please confirm", "Proposal for Esther to review", "Christmas stretch goal", "engine", "Internal/Public"; unconfirmed defaults now show a gentle "Suggested default" tag |
| UR-2.4 | Clear actions and confirmations everywhere | B | ✅ | Save confirmations (toasts) on settings, services, prices, horse records, lessons, invoices; confirm before destructive actions |
| UR-2.5 | Consistent money ($10.00), date and time (3:30 PM) formatting | B | ✅ | Shared formatters used across Today, Lessons, Horses, Money, Settings, Boarding and board charges; payment methods shown by name |
| UR-2.6 | Remove duplicate settings and navigation destinations | B | ✅ | Invoice prefix and due days only in Billing; proration only in Boarding; Services link only in Settings |
| UR-2.7 | Nothing appears functional unless it is | B | ⬜ | |
| UR-2.8 | Term map: lastDayOfMonth → Last day of the month; lesson_private → Private lesson; retro → Apply to previous lessons; future → Apply to upcoming lessons; custom → Choose which lessons to cover; actuals entered → Final cost entered; reconcile → Review and confirm final costs; Opening balance → Balance carried over from before using Southern Crown (explained); Trade credit → Credit earned through work or services (explained); 1000 cents → $10.00; 15:30 → 3:30 PM | B | 🟨 | Done for board due dates, invoice statuses, lesson types, services states, lesson times; care-visit wording next |
| UR-2.9 | Unconfirmed preferences shown as clear setup choices, not developer notes | B | ✅ | "Suggested default" tag, cleared once saved |
| UR-2.10 | Plain language in Website Studio | A | 🟨 | Studio labels follow the new wording |

## 3. Settings overhaul
| ID | Requirement | Asg | Status | Notes |
|---|---|---|---|---|
| UR-3.1 | Sections: My Barn · Lessons & Packages · Boarding & Training · Horse Care · Billing & Payments · Brand & Appearance · My Website · Services I Offer · Account & Security · Data & Backups | B | ✅ | Your business (My barn, Lessons & packages, Boarding, Horse care, Billing & payments, Services I offer) · Look & website · Account (Data & backups, Account & security) |
| UR-3.2 | Every page: descriptions, examples, proper inputs, explicit Save, saved confirmation, unsaved-changes warning, "applies to future only" explanations | B | ✅ | Purpose-built fields, examples, explicit Save with change count, Undo, toast confirmation, unsaved-changes warning, "applies from now on" note; e2e-tested |
| UR-3.3 | One authoritative location per setting (no duplicates) | B | ✅ | Engine reads invoice settings from Billing and board policy from Boarding; older copies read only as a fallback (unit-tested) |
| UR-3.4 | My Barn: full address, private legal/business info, contacts, separate public address visibility, city-only option | B | ✅ | Street address, town/state/ZIP, public town, "print full address on invoices" and "show street address on website" switches. Legal name and contacts in the same section. |
| UR-3.5 | Lessons & Packages: lesson/package pricing moved here; editable types, sizes, prices; explained allocation options | B | ✅ | Lessons & packages links to Services I offer, where lesson types, packages (with lesson count) and board types can be added and priced with a start date; allocation choices explained in plain words |
| UR-3.6 | Cancellation policy: none, standard choices, custom; never charges without a configured, approved policy | B | 🟨 | "No cancellation fee" is the only choice and is explained; fee options wait for Esther's policy (never charged automatically) |
| UR-3.7 | Boarding & Training: due day (any day or last calendar day), short-month handling, current vs upcoming month, board/training types and prices, proration, horse-use credit amounts/limits/carry-forward, late payment policy, concrete examples | B | ✅ | Due in advance / during / after the month; any day 1–31 or last day, short months fall on the last day; proration on/off; late fee suggestion with grace days (never added automatically); live examples incl. February; each month keeps the policy it started with; 9 unit + 5 engine tests |
| UR-3.8 | Billing & Payments: merged; one invoice prefix and due-date rule; financial start date explained; dollars everywhere; configurable payment methods; enabled vs unconfirmed clear; safeguards kept | B | ✅ | Merged; one prefix (validated) with example number; due days; payment-method chips; horse-use credit; records start date explained |
| UR-3.9 | Brand & Appearance: visual color pickers, live preview, logo upload (after storage decision), invoice/document preview, secondary unconfirmed | B/C | ⬜ | Logo needs UR-10 |
| UR-3.10 | Services I Offer: no "modules"; Not offered / Barn use only / Offer on my website, each explained; never auto-publishes; history kept | B | ✅ | Services I offer: Off · On · On + website, explained; "On + website" never publishes; prices with history and start dates |
| UR-3.11 | Data & Backups: working exports, what each includes, how to protect records, reminders only with a real export workflow | B | ✅ | Full backup file and accountant spreadsheets (clients, invoices, payments, expenses), saved to the device only; "last downloaded" shown; Today reminds when a backup is older than the chosen interval |
| UR-3.12 | My Website settings live with Website Studio | A/B | 🟨 | Studio built; settings page in B |

## 4. Navigation and everyday workflows
| ID | Requirement | Asg | Status | Notes |
|---|---|---|---|---|
| UR-4.1 | Horses and Boarding prominent, not under More, without crowding the phone bar | B | ✅ | Built: Today · Lessons · Clients · Horses · Money; Horses has All horses · Boarding · Farrier, vet & dental; Settings and More in the top bar |
| UR-4.2 | Remove duplicate Services navigation | B | ✅ | Services only under Settings |
| UR-4.3 | Responsive desktop layout (not a phone column) | B | ✅ | Side navigation at 960 px and wider; two-column horse profile; wider pages; e2e screenshots at 1280 px |
| UR-4.4 | Confirm before resetting visitor demo | A | ✅ | Asks before Start over (More, banner, setup-error screen); declining keeps the demo. e2e-tested locally and in the live phone test |
| UR-4.5 | Keep monitoring mobile loading performance | all | 🟨 | Throttled benchmark + live timings each deploy |
| UR-4.6 | Keep password-free demo | all | ✅ | Live-tested on iPhone/Android each demo deploy |

## 5. Lessons
| ID | Requirement | Asg | Status | Notes |
|---|---|---|---|---|
| UR-5.1 | AM/PM times | B | ✅ | 3:30 PM everywhere lessons appear |
| UR-5.2 | Recurring lessons; occurrence changes and cancellations | C | ✅ | Built: every week or every 2 weeks, optional last date, 8-week rolling schedule, change one / this and future / end; deterministic ids enforced by rules; 6 unit + 3 rules tests + e2e |
| UR-5.3 | Lesson type and price selection | C | ✅ | Lesson type picker with prices and a note that nothing is charged until completion; demo has four types |
| UR-5.4 | Trainer assignment (incl. future assistants) | C | ✅ | Trainers list in Lessons & packages settings; trainer on lessons and series |
| UR-5.5 | Clear package/credit allocation | B/C | ⬜ | |
| UR-5.6 | Recurring lessons never create duplicate charges or consume credits before completion | C | ✅ | Series write scheduled lessons only; rules refuse changes to completed lessons; tested |

## 6. Invoices and money
| ID | Requirement | Asg | Status | Notes |
|---|---|---|---|---|
| UR-6.1 | Fix contradictory messages (e.g. "Nothing waiting to be invoiced" above drafts) | B | ✅ | Money rebuilt: drafts and overdue under "Needs attention"; totals agree with lists |
| UR-6.2 | Distinguish uninvoiced charges · drafts · finalized awaiting share/payment · partially paid · paid | B | ✅ | Ready to invoice · Draft · Unpaid · Partly paid · Overdue · Paid, with owed / overdue / not-invoiced totals |
| UR-6.3 | Review, finalize, share obvious from client and Money screens | B | ✅ | Review → Finalize → Share → Paid steps on every invoice; choose which charges to invoice |
| UR-6.4 | Finalize and send stay separate intentional actions; never auto-send | all | ✅ | Current behavior; keep |
| UR-6.5 | Keep finalized immutability and audit safeguards | all | ✅ | Enforced in rules + tests |

## 7. Horse profiles
| ID | Requirement | Asg | Status | Notes |
|---|---|---|---|---|
| UR-7.1 | Profile picture and gallery | C | 🟨 | Profile picture and gallery screens built with clearly labeled sample images; uploads switch on with storage (UR-10) |
| UR-7.2 | Basics: name, breed, age, sex, etc. | C | ✅ | Name, barn name, breed, sex, year of birth (age), height in hands, coat, markings |
| UR-7.3 | Ownership and emergency contacts | C | ✅ | Owners & contacts from horseAccess (owner, co-owner, lessee, authorized) with emergency contact; billing owner separate (D58) |
| UR-7.4 | Stall and turnout | C | ✅ | Stall, turnout, turnout notes |
| UR-7.5 | Feeding, supplements, medication | C | ✅ | Morning / midday / evening / hay / supplements / important notes; medications with dose, timing, end date |
| UR-7.6 | Allergies, injuries, restrictions | C | ✅ | Allergies & restrictions card on every profile, highlighted when filled in |
| UR-7.7 | Vaccinations + documents | C | 🟨 | Vaccinations with status (current / due soon / overdue); document list built with sample documents; attaching files waits for storage |
| UR-7.8 | Coggins, certificates, expiration dates | C | ✅ | Coggins with expiry, suggested from the usual interval; expired shown clearly |
| UR-7.9 | Vet, dental, farrier history (shoeing details, photos) | C | ✅ | Vet, dental, farrier and deworming history merged with billed care visits |
| UR-7.10 | Care reminders and upcoming appointments, shown on Today | C | ✅ | "Horse care coming due" on Today (30 days ahead, overdue first); badges on the horse list |
| UR-7.11 | Training/ride logs, progress notes, photo updates | C | ✅ | Training & ride log with type, rider, minutes, notes, rating; completed lessons included; upcoming lessons on the horse |
| UR-7.12 | Linked boarding and financial records | C | ✅ | Boarding card and billing owner link on the profile |
| UR-7.13 | Horse care is horse management, not only invoicing | C | ✅ | Horses area is horse management first; billing stays in care visits |

## 8. Enter once, use everywhere
| ID | Requirement | Asg | Status | Notes |
|---|---|---|---|---|
| UR-8.1 | One farrier visit updates care history, final cost, next reminder, optional client charge, photos/documents, future owner sharing; connected actions with confirmations and financial safeguards | C | 📐 | Care visit is the single source; docs/02 §10 |
| UR-8.2 | Apply the principle platform-wide | all | 🟨 | Review item for every new feature |

## 9. Future private boarder portal (design now, build later)
| ID | Requirement | Asg | Status | Notes |
|---|---|---|---|---|
| UR-9.1 | Boarders see their horses, shared photos/albums, progress, vaccinations/Coggins, shared care history, appointments, documents, invoices/payments/balances | D | 📐 | |
| UR-9.2 | Esther controls private vs shared per item; nothing automatic | C/D | 📐 | Every horse record carries a sharing flag, default private |
| UR-9.3 | Families, multiple horses, owners and authorized people | C/D | 📐 | Horse access records |
| UR-9.4 | Four-step sharing: horse → photo → note → share? | C/D | 📐 | |
| UR-9.5 | Configurable owner notifications | D | ⬜ | Must stay free (no paid email/SMS) |

## 10. Photo and document storage
| ID | Requirement | Asg | Status | Notes |
|---|---|---|---|---|
| UR-10.1 | Research storage for horse photos, galleries, vaccination/Coggins/care documents, logos, public website photos, future boarder access | A | 🟨 | Drive proof of concept approved Dec 13 (D60), demo only; Android first. Full architecture committed only after its results. docs/15 §4 |
| UR-10.3 | Esther owns and keeps control of all business files | C | 📐 | D60; files created by and owned by the business (Esther's) Google account; staff upload path evaluated in the proof of concept |
| UR-10.4 | Uploading and viewing feel native, not like managing Drive | A/C | 🟨 | Proof-of-concept screen is in-app (camera, photo, PDF, thumbnails, viewer); no Drive screens |
| UR-10.5 | Boarders not permanently required to have Google accounts; Esther never manages folder permissions by hand | C/D | 📐 | Provider-neutral FileRef/FileStore layer; alternative access approaches in docs/15 §5 |
| UR-10.6 | Proof of concept tests camera, existing photos, PDFs, thumbnails, connection persistence, mobile connections, installed app; Android primary | A | 🟨 | Built and deployed to the demo (More → Storage test); Google window verified on the live demo on both phone engines; Katie runs it on Android + iPhone after Assignment 5 |
| UR-10.7 | Public website images: evaluate capacity, quality, performance, free-plan limits before committing | A | 🟨 | Evaluation in docs/15 §6 with first live timings (edge-cached Hosting about 10× faster than Firestore); real-phone measurements pending Katie's test |
| UR-10.2 | $0; no billing without approval; no public links for private records; no large files in Firestore; keep public/private separation | all | ✅ | Constraints recorded |

## 11. Development order
| ID | Requirement | Status |
|---|---|---|
| UR-11.1 | A: Website Studio, site stays unpublished → B: usability + Settings + boarding policies → C: horses, care, storage, training logs, recurring lessons → D: boarder portal | ✅ recorded in docs/05 |

## 12. Testing and acceptance
| ID | Requirement | Status |
|---|---|---|
| UR-12.1 | Test deployed experience on iPhone, Android, desktop | 🟨 iPhone/Android automated on each demo deploy; desktop checks added per feature |
| UR-12.2 | Saves confirmed, settings persist after reload | ✅ (B) |
| UR-12.3 | Financial accuracy, history preservation, permissions, demo isolation, performance | 🟨 existing suites; extended per feature |
| UR-12.4 | Regression tests for corrected issues | ongoing |
| UR-12.5 | This checklist in every progress report | ✅ |
