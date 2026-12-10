# Firestore Schema (Proposed)

Conventions:
- All money is in integer cents (`amountCents`).
- Dates are `YYYY-MM-DD` strings. Times are `HH:mm` in America/New_York.
- Every doc carries `createdAt`, `createdBy`, `updatedAt` and `updatedBy`.
- Deletes are soft (`archived: true`) for anything referenced by financial records.

Access codes:
- O = owner
- F = `finance` permission
- L = `lessons` permission
- H = `horses` permission
- W = `website` permission
- I = `inquiries` permission
- Pub = public

## Configuration
| Path | Purpose | Read | Write |
|---|---|---|---|
| `users/{uid}` | role (`owner`/`staff`), `active`, `permissions{}`, displayName | self, O | O |
| `settings/business` | Profile in §4 of the requirements, logo refs | any active user | O |
| `settings/billing` | invoice prefix, payment terms, accepted payment methods + instructions (Venmo/Zelle handles), late-fee text, tax flag (default off) | F | O |
| `counters/invoices` | next invoice number (transaction-incremented) | F | F |
| `serviceCatalog/{id}` | name, category (`lesson`,`board`,`training`,`show`,`camp`,`party`,`photo_session`,`gift`,`misc`), defaultPriceCents, durationMin, creditsGranted, active, `showOnWebsite` (default false) | L,F | O |

## Operations (no money fields)
| Path | Key fields | Read/Write |
|---|---|---|
| `clients/{id}` | name, riders[] (name, age group, level), phone, email, emergency contact, household/family link, notes, status (`prospect`,`active`,`inactive`), tags | L/H read, O write (staff write configurable) |
| `horses/{id}` | name, ownerClientIds[], `ownership` (`client`,`barn`,`lease`), breed, color, DOB, stall, careNotes, feed, turnout, vet/farrier/dental/vaccine dates and next-due, status | H |
| `lessons/{id}` | date, time, durationMin, type (private/semi/group/parent-child), clientId, riderName, horseId, instructorUid, status (`scheduled`,`completed`,`no_show`,`cancelled_late`,`cancelled`), notes, `creditEntryId?` | L |
| `careLog/{id}` | horseId, date, type (vet/farrier/medication/injury/note), details, nextDue | H |
| `inquiries/{id}` | name, email, phone, interest, message, createdAt, `status` (`new`,`contacted`,`closed`) | **Pub create-only (validated)**; I read/update |

## Finance (F only)
| Path | Key fields |
|---|---|
| `boardAgreements/{id}` | horseId, clientId, boardType (full/partial/pasture/custom), monthlyRateCents, startDate, endDate?, extras[] |
| `invoices/{id}` | number (e.g. `SCE-2026-0001`), clientId, issueDate, dueDate, lines[] {serviceId?, description, qty, unitCents, amountCents, lessonPackageCredits?}, subtotalCents, totalCents, status (`draft`,`issued`,`partial`,`paid`,`void`), period (for board), memo |
| `payments/{id}` | clientId, date, amountCents, method (`cash`,`check`,`venmo`,`zelle`,`card_external`,`other`), reference, allocations[] {invoiceId, amountCents}, unappliedCents |
| `creditLedger/{id}` | clientId, rider?, delta (+N purchased / −1 used / ±adjust), reason, invoiceId?, lessonId?, expiresOn? |
| `expenses/{id}` | date, vendor, category, amountCents, method, notes, `receiptMediaId?`, horseId? (for rebill) |
| `giftCertificates/{id}` | code, purchaser, recipient, valueCents or lessons, issued, expires?, status, redeemedOnInvoiceId? |
| `clientBalances/{clientId}` | cached `balanceCents`, `credits` (recomputable; updated in same batch as source docs) |
| `auditLog/{id}` | actorUid, action, collection, docId, before/after summary, at: append-only |

## Website
| Path | Read | Write |
|---|---|---|
| `siteStatus/current` | Pub | O |
| `siteDraft/{pageId}` (home, about, lessons, boarding, facility, gallery, contact, gift-certificates) | W | W |
| `siteMedia/{id}` + `siteMedia/{id}/chunks/{n}` | W | W (size-capped) |
| `sitePublished/{pageId}` | Pub | O (publish action copies draft → published) |
| `sitePublishedMedia/{id}` + chunks | Pub | O |

## Media consent (applies to `siteMedia`)
Each image carries the following fields:
- `photographer` (credit)
- `permission` (`unknown`,`requested`,`granted`)
- `containsMinors` (bool)
- `parentConsent` (`n/a`,`unknown`,`granted`)
- `approvedByOwner` (bool)
- `location` (`this_facility`,`show_venue`,`other`)

Publish rules:
- Rules refuse to copy an image to `sitePublishedMedia` unless `approvedByOwner` is true and `permission` is `granted`, and, when `containsMinors` is true, `parentConsent` is `granted`.
- Show-venue photos can't carry a facility caption.

`siteTestimonials/{id}` stores author, quote, `permissionGranted` and approved. Unapproved testimonials never publish.

## Private media
`privateMedia/{id}` + chunks, for receipts and horse photos. Access follows the parent record's permission.

## Indexes (initial)
- `lessons(date, time)`
- `lessons(clientId, date desc)`
- `invoices(clientId, issueDate desc)`
- `invoices(status, dueDate)`
- `payments(clientId, date desc)`
- `creditLedger(clientId, createdAt)`
- `expenses(date desc)`
- `inquiries(status, createdAt desc)`
