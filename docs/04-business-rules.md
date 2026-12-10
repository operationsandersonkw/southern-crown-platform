# Business Rules (Draft: editable assumptions are marked ⚙)

## Money
- R1. Client balance = Σ issued/partial/paid invoice totals − Σ payments (excluding void). A positive balance means the client owes money.
- R2. Issued invoices are never edited or deleted. They are voided (with a reason) and reissued. Drafts can be edited freely.
- R3. A payment may cover several invoices, oldest first by default. Any unapplied amount stays as account credit.
- R4. Invoice numbers are sequential and never reused: `SCE-YYYY-NNNN` ⚙ prefix.
- R5. No card processing in the app. Payments are recorded after the fact. Invoices can show Venmo or Zelle instructions ⚙.
- R6. Sales tax is off ⚙ (Esther to confirm with her accountant).

## Lesson credits
- R7. Buying a package (invoice line with `creditsGranted`) adds credits when the invoice is **issued** ⚙ (alternative: when paid).
- R8. Completing a lesson uses 1 credit if available. Otherwise it creates a pay-per-lesson charge on the next invoice ⚙.
- R9. A late cancellation or no-show uses a credit ⚙ (policy window, e.g. 24 h, is configurable).
- R10. Credits do not expire ⚙ (optional expiry date per package).
- R11. Credits belong to the client account (household) and can be used by any rider in it ⚙.

## Board
- R12. Board is billed monthly in advance ⚙. Generate-month creates draft invoices for active agreements, which Esther reviews and then issues.
- R13. The first and last months are prorated by day ⚙ (on/off).

## Website
- R14. Nothing becomes public except through the owner's Publish action.
- R15. The legal name, client names, horse owners, prices ⚙ and unapproved photos are never on the public site unless explicitly entered into published content.
- R16. Facility copy is limited to confirmed facts. The draft editor shows a reminder.
