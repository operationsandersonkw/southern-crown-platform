# Data Model (Revised against the full brief)

## Conventions
- Money is in **integer cents**. Dates are `YYYY-MM-DD` in America/New_York; timestamps are server time.
- Every doc carries `createdAt/By`. Mutable docs also carry `updatedAt/By`.
- **Nothing financial is ever deleted or edited in place.** Corrections are reversal docs (`reversalOf`/`reversedBy`).
- Operational records are archived (`status: archived`), never deleted while referenced.
- Deterministic IDs give idempotency where duplicates must be impossible (see `04` §0).
- **Access codes:**
  - O = owner
  - F = `finance`
  - L = `lessons`
  - H = `horses`
  - C = `care`
  - W = `website`
  - P = `publish`
  - I = `inquiries`
  - E = `events`
  - A = any active user

---
## sce-business

### 1. Identity and audit
| Collection | Key fields | Read | Write |
|---|---|---|---|
| `invitations/{email}` | role, permissions, invitedBy, status | O | O |
| `users/{uid}` | email, displayName, role, permissions{}, active | self, O | O (self-create only from a matching invitation) |
| `auditLog/{id}` | actorUid, commandId, action, refs[], summary, at | O | create-only, in the same transaction as the change |
| `commands/{commandId}` | type, actorUid, at, resultRefs | F | create-only (idempotency key) |

### 2. Configuration (§07, §29)
| Collection | Key fields | Read | Write |
|---|---|---|---|
| `settings/{section}` | `businessProfile`, `brand`, `website`, `lessons`, `boarding`, `horseCare`, `events`, `giftCertificates`, `invoicing`, `financial`, `backups`, `onboarding` | A (financial sections: F) | O |
| `settingsHistory/{id}` | section, before, after, effectiveFrom, reason, by | O | create-only |
| `modules/{moduleId}` | `state`: `disabled`, `internal` or `public`; disabledAt; note | A | O |
| `catalog/{itemId}` | kind (`service`, `package`, `addon`, `boardType`, `careService`, `eventPackage`), module, incomeCategoryId, name, description, `state` (3-state), `priceVisibility` (`hidden`/`public`), `priceVersions[]` {effectiveFrom, amountCents, unit (`each`, `hour`, `month`, `child`), creditUnits?, durationMin?, notes}, eventPackage extras (capacity, extraUnitCents, maxCapacity, depositPct, checklist[]), markup rules | A | O |
| `categories/{id}` | type (`income`/`expense`), name, active, `system` (opening balances and noncash categories are system and excluded from revenue) | A | O |
| `counters/{name}` | invoice and certificate sequences | F | F (transaction) |

**Seeds:**
- Catalog: lesson single $75; 4-pack $240 (4 credits); 8-pack $440 (8 credits).
- Board: Full $750/month, **enabled**. Pasture $500, **draft, unconfirmed**. Custom rate (internal).
- Horse-use: $10 per lesson.
- Party packages: Pony Party and Enchanted Pony Party, as specified in §19, **state disabled**.
- Photography packages: §20's three packages and their add-ons, **state disabled**.
- Late fee: $0, disabled.
- Holding and handling fee: $0, disabled.
- Payment methods:
  - Cash, check and Venmo: enabled
  - Bank transfer and Other: configurable
  - Zelle: disabled (pending approval)

### 3. People and horses (§11, §12)
| Collection | Key fields | Read | Write |
|---|---|---|---|
| `accounts/{id}` (individual or family billing account) | name, type, status (`prospective`, `active`, `inactive`, `archived`), billingContact{name, phone, email}, contacts[] {name, relation, phone, email, emergency?}, notes, tags | L, H, C, F | L, F |
| `riders/{id}` | accountId, name, level?, notes, active | L, F | L |
| `horses/{id}` | name, `classifications[]` (`private`, `farm`, `leased`, `lesson`, `pony`, custom), ownerAccountId?, breed/color/sex/yearOfBirth/markings (all optional), `lessonUse`{eligible, creditEligible, compensationCentsOverride?}, status, careNotes | A | H |
| `careNotes/{id}` (non-financial history) | horseId, date, category, provider, notes, nextDue | H, C | H, C |

### 4. Schedule and lessons (§13, §23)
| Collection | Key fields | Read | Write |
|---|---|---|---|
| `lessons/{id}` | date, time?, lessonTypeId, accountId, riderId, horseId?, instructorUid?, `status` (`scheduled`, `completed`, `canceled`, `rescheduled`), rescheduledTo?, notes, `settlement` (cached summary: `credit`, `charge` or `none`) | L | L. Completion runs a finance command (see note). |
| `appointments/{id}` | type (`visit`, `custom`), date/time, refs, notes | A | A |

Note on completion: staff without `finance` can complete a lesson. The settlement is written by a constrained rule path that only allows the posting shapes `completeLesson` produces, and the plan is reviewed by owner audit. *(See risk R5 in `05`.)*

### 5. Finance (all F only)
| Collection | Purpose and key fields |
|---|---|
| `charges/{id}` | One obligation line: accountId, riderId?, horseId?, date, servicePeriod?, incomeCategoryId, catalogItemId?, priceVersion snapshot, description, qty, unitCents, discountCents, amountCents, `source`{type: `lesson`, `package`, `board`, `care`, `show`, `event`, `certificate`, `custom`, `opening`, `lateFee`; refId}, `status` (`open`, `invoiced`, `void`), invoiceId?, reversalOf? |
| `invoices/{id}` | number `SCE-YYYY-NNNN`, accountId, issueDate, dueDate, servicePeriod?, `status` (`draft`, `finalized`, `void`), `lines[]` snapshot (charges, credits applied, horse-use credits), totals, business/brand/instructions **snapshots**, finalizedAt, voidReason. Payment status (`unpaid`, `partial`, `paid`, `overdue`) is **derived** from allocations and the due date, cached as `paidCents`. |
| `payments/{id}` | **Cash only.** accountId, date, `type` (`receipt`, `refund`), amountCents, method, reference, notes, unallocatedCents (cache) |
| `creditMemos/{id}` | **Noncash monetary credit:** accountId, amountCents, reason (`retroReversal`, `certificateRedemption`, `opening`, `goodwill`, `correction`), refs |
| `allocations/{id}` | fromType (`payment`, `creditMemo`), fromId, invoiceId, amountCents, date, reversedBy?. Moving money between invoices is reallocation, **never new income**. |
| `creditLots/{id}` | Lesson-unit credits: accountId, riderId? (restricts use), `kind` (`package`, `trade`, `certificate`, `opening`, `adjustment`), units, unitValueCents? (package price ÷ units, for reporting only), sourceChargeId?, tradeDescription?, tradeValueCents? (memo only), date |
| `creditUses/{id}` | lotId, lessonId, units, date, reversedBy? |
| `boardCredits/{id}` | Horse-use compensation ledger (noncash $): accountId, horseId, lessonId?, `kind` (`earned`, `applied`, `adjusted`, `reversed`, `opening`), amountCents ±, boardChargeId?, invoiceId? |
| `boardAssignments/{id}` | horseId, accountId, boardTypeId, rateCentsOverride?, discountCents?, start, end?, addOns[] {catalogItemId, rateCents}, notes |
| `boardRuns/{YYYY-MM}` | Monthly batch: status (`draft`, `finalized`), convention snapshot, items[] (preview), finalizedAt |
| `careVisits/{id}` | date, providerName, categoryId, status (`planned`, `completed`, `reconciled`), `lines[]` {horseId, service, billTo (`owner`, `farm`, `shared`), accountId?, shareSplit?, estimateCents, actualCents, chargeId?}, advancePaymentIds[], providerExpenseId?, holdingFeeCents (default 0) |
| `expenses/{id}` | datePaid, vendor, expenseCategoryId, amountCents, method, description, links{horseId, accountId, careVisitId, showId, eventId}, reimbursable, receiptMediaId?, reversalOf? |
| `giftCertificates/{id}` (XMAS-S) | code (unique, from counter), purchaser, recipient, issueDate, kind (`value`, `lessons`), faceCents or faceUnits, saleChargeId, status (`active`, `partially_redeemed`, `redeemed`, `void`), terms snapshot. Redemptions are `creditLots` (lessons) or `creditMemos` (value), referenced by `redemptions[]`. |
| `accountSummaries/{accountId}` | Cache: receivableCents, unallocatedCents, lessonCredits, tradeCredits, boardCreditCents, updatedByCommand. Rewritten in every command transaction. A "Verify balances" tool recomputes it from source records. |
| `monthSummaries/{YYYY-MM}` | Cache: cashInCents, cashOutCents, chargesByCategory{}, expensesByCategory{}, noncash{}. |

### 6. Inquiries, events, shows (§18 to §22)
| Collection | Key fields | Release |
|---|---|---|
| `inquiries/{id}` (I) | name, phone, email, type, date, source (`email`, `phone`, `text`, `facebook`, `walk-in`, `other`), serviceInterest, notes, followUpOn, assigneeUid, status (`new`, `contacted`, `awaiting_response`, `visit_scheduled`, `quote_provided`, `converted`, `closed`), convertedTo{accountId or eventId} | XMAS (convert to client). Convert to event is JAN. |
| `events/{id}` (E) | type (`party`, `photo`, `camp`, `clinic`, `custom`), status (`inquiry`, `quote`, `awaiting_approval`, `awaiting_deposit`, `confirmed`, `completed`, `canceled`), date/time, accountId, packageItemId + priceVersion, headcount, addOns[], discounts, estimate{revenue, costs}, chargeIds[], expenseIds[], checklist[] | **JAN** |
| `shows/{id}` (E) | name, venue, dates, entries[] {riderId, horseId, fees[]}, sharedCosts[] {expenseId, allocation[], reviewed}, estimate versus actual | **JAN** |

### 7. Private media
`privateMedia/{id}` holds metadata; `privateMediaBlobs/{id}_{variant}` holds the bytes. Used for receipts and horse photos, at most 1600 px and 300 KB. Read and write follow the linked record's permission.

### 8. Website drafts (W; publishing requires P)
| Collection | Key fields |
|---|---|
| `siteDraft/{pageId}` | page `state`, sections[] {id, type, state, fields}, updatedAt |
| `siteAnnouncements/{id}` | type (`openings`, `certificates`, `camps`, `shows`, `improvements`, `closures`, `custom`), text, startOn?, expireOn?, state |
| `siteTestimonials/{id}` | author, quote, `permissionGranted`, `approvedByOwner`, state |
| `siteMedia/{id}` | category, alt, caption, photographer, `permission` (`unknown`, `requested`, `granted`), `containsMinors`, `parentConsent`, `approvedByOwner`, `isPlaceholder`, `location` (`this_facility`, `show_venue`, `other`), source (`owner_upload`, `facebook`, `other`), version, variants[], backend |
| `siteMediaBlobs/{id}@{v}_{variant}` | bytes. Caps: thumb 150 KB, medium 400 KB, large 800 KB. |
| `publications/{id}` | requestedBy, approvedBy, items[], diff, status (`pending`, `uploading`, `switched`, `failed`), websitePublicationId |

Facebook-sourced images can never be marked `approvedByOwner` without `permission: granted` (rule). Placeholders are flagged and **cannot be published**.

---
## sce-website (public)
| Collection | Read | Write |
|---|---|---|
| `site/current` {mode, publicationId, publishedAt} | public | publishers |
| `publications/{pubId}/pages/{pageId}` (whitelisted fields only) | public, only when mode ≠ `private` and `pubId == current` | publishers, shape-validated |
| `media/{id}@{v}` (alt, caption, credit, variants, dimensions only) and `mediaBlobs/{id}@{v}_{variant}` | public (same gate) | publishers, size-capped |
| `publishers/{uid}` | nobody | console only |

## sce-demo
Same schema and rules as sce-business, plus a seeding command. It never shares data with production.

## Indexes (initial)
- `lessons(date,time)`, `lessons(accountId,date desc)`, `lessons(horseId,date desc)`
- `charges(accountId,status,date)`
- `invoices(accountId,issueDate desc)`, `invoices(status,dueDate)`
- `payments(accountId,date desc)`
- `allocations(invoiceId)`
- `creditLots(accountId,date)`, `creditUses(lotId)`
- `boardCredits(accountId,date)`
- `expenses(datePaid desc)`, `expenses(expenseCategoryId,datePaid)`
- `inquiries(status,followUpOn)`
- `careVisits(date)`
