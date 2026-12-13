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
| UR-2.1 | Audit for raw developer terms and config values | B | ⬜ | Full audit list to be produced at start of B |
| UR-2.2 | Explain or replace accounting jargon | B | ⬜ | |
| UR-2.3 | Remove internal development notes ("please confirm", "Proposal for Esther to review", "Christmas stretch goal", "engine") | B | ⬜ | |
| UR-2.4 | Clear actions and confirmations everywhere | B | ⬜ | |
| UR-2.5 | Consistent money ($10.00), date and time (3:30 PM) formatting | B | ⬜ | |
| UR-2.6 | Remove duplicate settings and navigation destinations | B | ⬜ | |
| UR-2.7 | Nothing appears functional unless it is | B | ⬜ | |
| UR-2.8 | Term map: lastDayOfMonth → Last day of the month; lesson_private → Private lesson; retro → Apply to previous lessons; future → Apply to upcoming lessons; custom → Choose which lessons to cover; actuals entered → Final cost entered; reconcile → Review and confirm final costs; Opening balance → Balance carried over from before using Southern Crown (explained); Trade credit → Credit earned through work or services (explained); 1000 cents → $10.00; 15:30 → 3:30 PM | B | ⬜ | Wording only; financial logic unchanged |
| UR-2.9 | Unconfirmed preferences shown as clear setup choices, not developer notes | B | ⬜ | |
| UR-2.10 | Plain language in Website Studio | A | 🟨 | Studio labels follow the new wording |

## 3. Settings overhaul
| ID | Requirement | Asg | Status | Notes |
|---|---|---|---|---|
| UR-3.1 | Sections: My Barn · Lessons & Packages · Boarding & Training · Horse Care · Billing & Payments · Brand & Appearance · My Website · Services I Offer · Account & Security · Data & Backups | B | ⬜ | |
| UR-3.2 | Every page: descriptions, examples, proper inputs, explicit Save, saved confirmation, unsaved-changes warning, "applies to future only" explanations | B | 🟨 | Reusable unsaved-changes warning built and used in Website Studio (tapping a link or closing the tab asks first; e2e-tested); Settings adopts it in B |
| UR-3.3 | One authoritative location per setting (no duplicates) | B | ⬜ | Merge Financial + Invoices & Payments |
| UR-3.4 | My Barn: full address, private legal/business info, contacts, separate public address visibility, city-only option | B | ⬜ | |
| UR-3.5 | Lessons & Packages: lesson/package pricing moved here; editable types, sizes, prices; explained allocation options | B | ⬜ | |
| UR-3.6 | Cancellation policy: none, standard choices, custom; never charges without a configured, approved policy | B | ⬜ | |
| UR-3.7 | Boarding & Training: due day (any day or last calendar day), short-month handling, current vs upcoming month, board/training types and prices, proration, horse-use credit amounts/limits/carry-forward, late payment policy, concrete examples | B | ⬜ | Engine change + financial tests; prospective only |
| UR-3.8 | Billing & Payments: merged; one invoice prefix and due-date rule; financial start date explained; dollars everywhere; configurable payment methods; enabled vs unconfirmed clear; safeguards kept | B | ⬜ | |
| UR-3.9 | Brand & Appearance: visual color pickers, live preview, logo upload (after storage decision), invoice/document preview, secondary unconfirmed | B/C | ⬜ | Logo needs UR-10 |
| UR-3.10 | Services I Offer: no "modules"; Not offered / Barn use only / Offer on my website, each explained; never auto-publishes; history kept | B | ⬜ | |
| UR-3.11 | Data & Backups: working exports, what each includes, how to protect records, reminders only with a real export workflow | B | ⬜ | |
| UR-3.12 | My Website settings live with Website Studio | A/B | 🟨 | Studio built; settings page in B |

## 4. Navigation and everyday workflows
| ID | Requirement | Asg | Status | Notes |
|---|---|---|---|---|
| UR-4.1 | Horses and Boarding prominent, not under More, without crowding the phone bar | B | 📐 | Approved Dec 13 (D61): Today · Lessons · Clients · Horses · Money; Boarding inside Horses; boarding alerts and quick actions stay on Today; Settings/More easy to find. docs/02 §16 |
| UR-4.2 | Remove duplicate Services navigation | B | ⬜ | |
| UR-4.3 | Responsive desktop layout (not a phone column) | B | ⬜ | |
| UR-4.4 | Confirm before resetting visitor demo | A | ✅ | Asks before Start over (More, banner, setup-error screen); declining keeps the demo. e2e-tested locally and in the live phone test |
| UR-4.5 | Keep monitoring mobile loading performance | all | 🟨 | Throttled benchmark + live timings each deploy |
| UR-4.6 | Keep password-free demo | all | ✅ | Live-tested on iPhone/Android each demo deploy |

## 5. Lessons
| ID | Requirement | Asg | Status | Notes |
|---|---|---|---|---|
| UR-5.1 | AM/PM times | B | ⬜ | Formatting pass |
| UR-5.2 | Recurring lessons; occurrence changes and cancellations | C | 📐 | Approved Dec 13 (D62): change one, change this and future, end series; completed lessons and financial records never modified. docs/02 §15 |
| UR-5.3 | Lesson type and price selection | C | ⬜ | |
| UR-5.4 | Trainer assignment (incl. future assistants) | C | 📐 | |
| UR-5.5 | Clear package/credit allocation | B/C | ⬜ | |
| UR-5.6 | Recurring lessons never create duplicate charges or consume credits before completion | C | 📐 | Occurrences are scheduled only; money only on completion (existing rule) |

## 6. Invoices and money
| ID | Requirement | Asg | Status | Notes |
|---|---|---|---|---|
| UR-6.1 | Fix contradictory messages (e.g. "Nothing waiting to be invoiced" above drafts) | B | ⬜ | Regression test |
| UR-6.2 | Distinguish uninvoiced charges · drafts · finalized awaiting share/payment · partially paid · paid | B | ⬜ | |
| UR-6.3 | Review, finalize, share obvious from client and Money screens | B | ⬜ | |
| UR-6.4 | Finalize and send stay separate intentional actions; never auto-send | all | ✅ | Current behavior; keep |
| UR-6.5 | Keep finalized immutability and audit safeguards | all | ✅ | Enforced in rules + tests |

## 7. Horse profiles
| ID | Requirement | Asg | Status | Notes |
|---|---|---|---|---|
| UR-7.1 | Profile picture and gallery | C | ⬜ | Needs UR-10 |
| UR-7.2 | Basics: name, breed, age, sex, etc. | C | ⬜ | |
| UR-7.3 | Ownership and emergency contacts | C | 📐 | Approved Dec 13 (D58): ownership and portal access are separate relationships. docs/02 §14 |
| UR-7.4 | Stall and turnout | C | ⬜ | |
| UR-7.5 | Feeding, supplements, medication | C | ⬜ | |
| UR-7.6 | Allergies, injuries, restrictions | C | ⬜ | |
| UR-7.7 | Vaccinations + documents | C | ⬜ | Needs UR-10 |
| UR-7.8 | Coggins, certificates, expiration dates | C | ⬜ | |
| UR-7.9 | Vet, dental, farrier history (shoeing details, photos) | C | ⬜ | Builds on care visits (D47) |
| UR-7.10 | Care reminders and upcoming appointments, shown on Today | C | ⬜ | |
| UR-7.11 | Training/ride logs, progress notes, photo updates | C | ⬜ | |
| UR-7.12 | Linked boarding and financial records | C | ⬜ | |
| UR-7.13 | Horse care is horse management, not only invoicing | C | 📐 | |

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
| UR-12.2 | Saves confirmed, settings persist after reload | ⬜ (B) |
| UR-12.3 | Financial accuracy, history preservation, permissions, demo isolation, performance | 🟨 existing suites; extended per feature |
| UR-12.4 | Regression tests for corrected issues | ongoing |
| UR-12.5 | This checklist in every progress report | ✅ |
