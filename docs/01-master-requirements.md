# Master Requirements: Traceability

**The governing document is [`00-master-brief.md`](00-master-brief.md)** (all 36 sections, Dec 10, 2026). This file does not restate the brief. It maps each section to where it is designed, and to its proposed release.

Release key:
- **XMAS**: minimum gift-ready release (Dec 23)
- **XMAS-S**: Christmas stretch; ships only if it passes its acceptance tests, otherwise stays disabled behind its module toggle
- **JAN**: proposed deferral, **needs Katie's approval**

Status: revised plan, **awaiting approval**.

| § | Topic | Designed in | Release |
|---|---|---|---|
| 01 | Overview | 02, 05 | — |
| 02 | Approach (phased, no silent deferrals, placeholders) | 05, 06 | — |
| 03 | Stack, Spark, D16, quotas, images, PWA | 02, 11 | XMAS |
| 04 | Security, preview, publish authorization, roles, handoff | 02 §3–4, 12 | XMAS. Staff *management UI* is JAN; the staff permission model and rules ship XMAS. |
| 05 | Business profile | settings seed, 10 | XMAS |
| 06 | Brand, editable logos, original crest retained | 02 §6, Settings | XMAS |
| 07 | Universal configuration, 3 service states, history snapshots | 03 §2, 04 §1 | XMAS |
| 08 | Public website: pages, copy, D17 email inquiries | 02 §5 | XMAS (stays unpublished until Esther approves) |
| 09 | Website Studio | 02 §5, 03 §8 | XMAS (structured editor). Announcement scheduling is XMAS-S. |
| 10 | Dashboard and quick actions | 05 P4 | XMAS |
| 11 | Clients and families, opening balances | 03 §3, 04 §9 | XMAS |
| 12 | Horses | 03 §3 | XMAS |
| 13 | Lessons, packages, unpaid, retroactive, trade, corrections | 04 §3 | XMAS |
| 14 | Boarding, pasture, prorating, monthly batch | 04 §4 | XMAS |
| 15 | Horse-use compensation | 04 §5 | XMAS |
| 16 | Farrier, vet and care reimbursements | 04 §6 | XMAS |
| 17 | Gift certificates | 04 §7 | XMAS-S (fallback JAN) |
| 18 | Horse shows | 04 §8 | **JAN** |
| 19 | Birthday parties | catalog drafts | XMAS as disabled draft packages. Party operational workflow is **JAN** (with §21). |
| 20 | Photography rentals | catalog drafts | XMAS as disabled draft packages. Operational records are **JAN** (with §21). |
| 21 | General events workflow | 03 §6 | **JAN** |
| 22 | Inquiry tracker (manual) | 03 §6 | XMAS (simple tracker). Converting an inquiry into an *event* is JAN; converting it into a client is XMAS. |
| 23 | Scheduling | 03 §4 | XMAS: lesson and care agenda (day and week). Recurring lessons, conflict warnings and other item types are **JAN**. ICS is optional and later. |
| 24 | Invoicing | 04 §2 | XMAS |
| 25 | Statements | 04 §2 | XMAS |
| 26 | Payments | 04 §2 | XMAS |
| 27 | Financial ledger, categories, expenses | 03 §5, 04 | XMAS |
| 28 | Reports and exports, backup and restore | 05 P6 | XMAS: monthly summary, receivables, client balances, Excel with 10 of the 12 tabs, CSV, backup and restore. The Events tab and event-performance report are **JAN**. |
| 29 | Settings | 03 §2 | XMAS, except the Events and Shows sections, which follow their modules. |
| 30 | First-time owner experience | 05 P6 | XMAS |
| 31 | Unknowns become editable placeholders | 08, 10 | XMAS |
| 32 | Demo data (isolated) | 02 §7 | XMAS, except the scenarios for deferred modules |
| 33 | Phases | 05 | — |
| 34 | Acceptance tests | 09 | All XMAS-scope tests before the gift |
| 35 | Communication | phase reports | — |
| 36 | Success criteria | 05 §MGR | — |

## Superseded statements in earlier docs
- Pasture board is now a **$500 placeholder** (§14). It is no longer "unknown".
- Payment methods: Venmo, cash and check are **confirmed**; bank transfer and other are configurable; **Zelle is pending approval** (§26).
- The public inquiry form is **not built** (§08, D17).
- Images: the "chunked documents" idea is replaced by size variants (D18).
- The public navigation is now **Home, About, Riding Program, Boarding, Experiences, Contact** (§08). The earlier ten-page site map is replaced.
- Gift-certificate *web page*: it becomes a section of Riding Program (§08), not its own page.
