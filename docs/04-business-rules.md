# Business and Financial Rules (Revised against the full brief)

⚙ defaults Q-B1 to Q-B7 are **provisional** (D38). They are shown as "unconfirmed" in Settings until Esther reviews them.

The ⚙ symbol marks a **documented default**. Each one is editable in Settings, flagged in `08` for confirmation, and never changed silently. Acceptance tests (§34) are cited as **T#** in the order listed in `09`.

## 0. Ledger principles (§27)
- **P1.** Five kinds of fact are recorded separately and never mixed:
  - **Charges**: what is owed (revenue at the charge level)
  - **Cash receipts and refunds**: payments
  - **Cash expenses**: what was paid out
  - **Noncash credits**: lesson units, trade units, horse-use board credit, credit memos
  - **Opening balances**
- **P2.** Receivable for an account = Σ open/invoiced charges − Σ allocations to its invoices. A **payment's unallocated amount is a credit on the account**; it is not income twice.
- **P3.** Cash report = Σ payment receipts − Σ refunds (in); Σ expenses (out). Invoices, credits, redemptions and allocations **never** count as cash.
- **P4.** Every financial action is a command that commits in **one transaction**. It writes:
  - its own `commands/{uuid}`, so retries and double taps are harmless
  - an `auditLog` entry
  - the updated `accountSummaries` and `monthSummaries`
- **P5.** These records use deterministic IDs, so they cannot be duplicated even under concurrent use:
  - `charge lesson_{lessonId}`
  - `creditUse use_{lessonId}`
  - `boardCredit earn_{lessonId}`
  - `charge board_{assignmentId}_{YYYY-MM}`
  - `charge care_{visitId}_{line}`
- **P6.** Corrections are reversals plus new records. An original is never edited.
  - Draft invoices are editable.
  - Finalized invoices are immutable; they are corrected by **void and reissue** or by a credit memo.
- **P7.** Prices are snapshotted on each charge and invoice. A price change creates a new `priceVersion` with an effective date and **affects only new charges** (T9).
- **P8.** Opening balances, dated the financial start date (⚙ Jan 1, 2027), are recorded as:
  - `opening` charges for amounts owed
  - `opening` credit memos for prepaid amounts
  - `opening` credit lots for lesson and trade units
  - `opening` board credits

  The `opening` category is excluded from revenue and income reports. No 2026 reconstruction is needed.
- **P9.** This is not tax accounting. Reports are operational and cash-basis, with charges shown alongside.

- **P10.** Stale previews: each posting plan records the versions of every document it read. The commit re-validates them in the transaction and refuses with "refresh preview" if any changed (D31).
- **P11.** Consumable balances (credit lots, board credits, unallocated payments, certificates) are decremented in-transaction, so concurrent use is impossible (D32).
- **P12.** Deterministic IDs carry a revision number, and corrections post a new revision (D33).
- **P13.** Invoices and reports always separate **cash received**, **cash refunded**, **credit-memo settlements** (noncash), **noncash credits**, **outstanding charges**, **reimbursements** and **unallocated payments**. A charge becoming invoiced, or a payment being reallocated, never changes cash or double-counts receivables.

## 1. Configuration states (§07)
- **S1.** Services, packages, add-ons, modules, pages, sections, galleries and announcements each have a state: `disabled`, `internal` or `public`. Price visibility is a separate setting (⚙ hidden).
- **S2.** `disabled` hides an item from new use, navigation, pickers and the public site. **Existing records, obligations, bookings and history stay visible and fully usable** (receivables can still be collected). Re-enabling needs no code (T10).
- **S2b.** Each catalog item has an **internal billing rate** and a separate **public advertised price** (which can be text such as "from $350"), each versioned independently (D30).
- **S3.** Financially significant settings changes show a plain-language explanation before saving, and are stored in `settingsHistory`.

## 2. Invoices, payments, statements (§24 to §26)
- **I1.** Numbers are `SCE-YYYY-NNNN`, sequential and never reused; they are assigned at finalize.
- **I2.** Invoice status is derived:
  - `paid`: allocations ≥ total
  - `partial`: 0 < allocations < total (T8: $300 against $750 leaves **$450 partial**)
  - `overdue`: unpaid or partial past the due date
  - `unpaid`: otherwise
- **I3.** A payment can be split across invoices (⚙ oldest first, adjustable before saving), left unallocated, or recorded in advance or as a deposit. A refund is a negative cash event linked to its payment.
- **I4.** Methods: cash, check and Venmo are confirmed. Bank transfer and Other are configurable. Zelle is disabled pending approval. No card or bank data is stored.
- **I5.** A statement covers a date range and shows:
  - opening balance, charges, payments, credits, adjustments and closing balance
  - lesson, trade and board credits in a **separate panel**
  - a plain explanation of why the amount is owed
- **I6.** Invoice and statement PDFs are generated on the phone and shared through Android's share sheet (text, email, Drive). No paid email service.

## 3. Lessons and credits (§13)
- **L1.** Packages: single $75 (1 credit), four $240 (4), eight $440 (8). No duration is assumed.
- **L2.** Buying a package creates a package charge and a credit lot. ⚙ Credits are available **when the package is recorded**, not when it is paid; the receivable tracks payment.
  - T1: $440 paid gives 8 credits; one completion leaves 7; cash stays $440.
- **L3.** Completing a lesson:
  - **with** an eligible credit uses one credit, chosen ⚙ oldest lot first, with rider-restricted lots before shared ones. No charge, no cash.
  - **without** a credit creates a real `lesson` charge at the current rate (T2: receivable +$75, cash unchanged).
- **L4.** Only `completed` lessons settle. Scheduled, rescheduled and canceled lessons do not, unless a configured cancellation policy (⚙ none) applies.
- **L5.** Retroactive allocation: when a package is bought, Esther chooses
  - **retroactive**: eligible unpaid lesson charges, ⚙ oldest first
  - **future only**
  - **custom split**: she picks the lessons

  The preview shows the credits used, the charges reversed, the net receivable change and the remaining credits. For each covered lesson:
  - an open (uninvoiced) lesson charge is voided by a reversal
  - a lesson charge on a finalized invoice gets a `retroReversal` credit memo applied to that invoice
  - a `creditUse` is created

  No duplicate revenue; the original history is preserved (T3). ⚙ Lessons that were already paid are not eligible.
- **L6.** Trade credits: a `trade` lot with quantity, date, description, an optional value **memo** and notes. They are noncash: no revenue, no cash. Allocation works the same way as L5.
- **L7.** Corrections to a lesson's date, rider, horse or settlement, and removal of duplicates, reverse all of its financial effects (credit use, charge, horse-use credit) and repost.

## 4. Boarding (§14)
- **B1.** Board types:
  - Full $750/month (enabled)
  - Pasture $500 (placeholder, unconfirmed)
  - Custom rate per assignment (internal)

  Discounts and recurring add-ons are per assignment. Multiple horses per account.
- **B2.** ⚙ The service month is the **current month**; the alternative "upcoming month" is a setting to confirm with Esther. Board is due on the **last calendar day** of the billing month.
- **B3.** ⚙ Prorating uses actual calendar days: `round(rate × days ÷ daysInMonth)` to the nearest cent, half up. It applies to start, end and mid-month changes. Proration can be switched off.
- **B4.** The monthly batch:
  1. Pick the month.
  2. Draft charges for each assignment, with proration, add-ons and horse-use credits applied (B5).
  3. Review and adjust.
  4. Finalize invoices and generate PDFs.

  Re-running is **idempotent**: deterministic charge IDs mean no duplicates (T5).
- **B5.** Late fees are disabled and $0.
- **B6.** The batch commits per account and tracks progress, so it can be resumed. Assignments added or corrected after finalize produce a **supplemental** charge or credit for that account and month (D34).

## 5. Horse-use compensation (§15)
- **H1.** ⚙ $10 per eligible completed lesson that uses a horse classified `private` with `lessonUse.creditEligible`. Configurable globally and per horse.
  - Earned automatically as `earn_{lessonId}` to the owner's account. Standalone manual entries are allowed.
  - Duplicates are impossible.
  - T4: three uses give a $30 credit that is traceable and noncash.
- **H2.** ⚙ Credits apply **only to board charges**, at the monthly batch, up to the account's board total for that month; board cannot go below $0. The excess carries forward (T5: $750 − $30 = **$720**; T6: floor and carry-forward).
- **H3.** Credits never offset care or other charges automatically.
- **H4.** A credit is reversed when its lesson is canceled or corrected. ⚙ If the credit was already applied to a finalized board invoice, the reversal creates a **negative carry-forward**, deducted from future earned credits. The finalized invoice is not changed. Provisional (D38). A **manual horse-use adjustment** (owner only, with a reason, audited) can write off or re-grant a balance.
- **H5.** Credit history shows earned, applied, carried, adjusted and reversed amounts. Reports show it as a noncash cost.

## 6. Farrier, vet and care (§16)
- **C1.** A care visit records the provider, category (farrier, vet, dental or custom), horses, services and estimated costs.
- **C2.** For each line, `billTo` is the owner (reimbursable), the farm (operating cost) or shared (manual split, reviewed).
  - Owner lines become `care` charges on **separate care invoices**, not forced into board.
  - Advance payments are allowed (as deposits, I3).
- **C3.** After the visit, Esther enters the actual amounts. Estimates are adjusted by reversal and repost while unbilled, or by a credit memo or extra charge once invoiced.
- **C4.** Paying the provider is an **expense recorded only when actually paid** (T7: a $200 invoice gives a receivable; the client's $200 receipt is cash in; the expense appears only when the provider is paid).
- **C5.** Each visit has a reconciliation view: billed vs collected vs paid to the provider vs the farm's share.
- **C6.** Holding and handling fees: ⚙ $0, disabled.

## 7. Gift certificates (§17), XMAS-S
- **G1.** A sale creates a `certificate` charge and the certificate (unique code), plus the payment. The cash is counted once, at sale.
- **G2.** A redemption converts the certificate into a lesson lot or a credit memo. It is **not new cash** and is not double revenue.
- **G3.** A certificate cannot be over-redeemed: the remaining value is checked inside the transaction.
- **G4.** No expiry or forfeiture without the owner's approval and a review of the applicable requirements (⚙ none).
- **G5.** Certificates sold on paper before the app can be entered as opening certificates.

## 8. Shows and events (§18, §21), JAN
- **E0.** At Christmas, parties and photography can be billed with **custom invoices** from their catalog items, and paid like any invoice (D29).
- **E1.** Shared costs are allocated manually or by a configurable rule, **reviewed before finalizing**. There is never an automatic unconfirmed division.
- **E2.** Event performance reports actual cash revenue and expenses, kept apart from estimates.
- **E3.** Party and photography package drafts are seeded **disabled**, with the §19 and §20 prices, capacities, add-ons and markups:
  - vendor rentals at cost +25%
  - food and decor procurement at retail +30% + $25
  - a 50% deposit
  - their checklists

## 9. Clients (§11)
- **K1.** Account statuses are prospective, active, inactive or archived. History is always preserved.
- **K2.** Families share packages and balances at the account level. ⚙ A lot can be restricted to one rider.
- **K3.** Opening balances follow P8; they are not new revenue.
- **K4.** Only the personal data needed is stored. Emergency contacts are optional.

## 10. Website (§08, §09)
- **W1.** Nothing becomes public except through an explicit, owner-authorized publish (see `02` §4).
- **W2.** An image cannot be published without owner approval, photographer permission, parent consent where minors appear, and not being a placeholder. Facebook images are never auto-approved.
- **W3.** Never published:
  - invented credentials, durations, ages or fees
  - old-facility claims
  - the legal name or surname until confirmed
  - the street address (⚙ hidden; Senoia, GA shown)
  - prices marked hidden
- **W4.** Announcements are hidden automatically outside their start and expiry dates. Board availability can show a count, general wording, or be hidden.
