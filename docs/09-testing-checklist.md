# Testing Checklist (from §34; T-numbers are cited in `04`)

How each test is checked:
- **U**: unit test of the engine
- **R**: rules test on the emulator
- **E**: end-to-end test on the emulator
- **D**: manual check on an Android device
- **M**: manual check

## Financial
| # | Test | How |
|---|---|---|
| T1 | 8 lessons for $440, paid: 8 credits; one completion leaves 7; cash stays $440 | U, E |
| T2 | Lesson with no credit at $75: receivable +$75, cash unchanged, history recorded | U, E |
| T3 | Retroactive package (previous / future / custom): eligible charges adjusted, no duplicate revenue, correct remaining credits | U, E |
| T4 | Three eligible horse uses give a $30 board credit that is traceable and noncash | U, E |
| T5 | $750 board less $30 = $720; re-running the batch creates no duplicates | U, E, plus a concurrency test (two runs at once) |
| T6 | Excess horse-use credits: board stops at $0 and the remainder carries forward | U |
| T7 | $200 farrier invoice gives a receivable; client's $200 receipt is cash in; expense only when the provider is paid | U, E |
| T8 | $300 paid against $750 leaves $450 and status partial | U, E |
| T9 | Package price $440 → $480 affects new purchases only | U, E |
| T9b | Corrections: change a lesson's rider, horse or date; delete a duplicate; void and reissue an invoice; refund. All are reversed and auditable. | U, E |
| T9c | Idempotency: double tap, retry and two tabs on any command create one result | U, E |

## Configuration and website
| # | Test | How |
|---|---|---|
| T10 | Disabling photography removes new options and the public page; existing history stays accessible | E |
| T11 | Draft changes stay private; preview requires sign-in; explicit publish updates the public site; unpublish removes public content | E, M |
| T12 | Unauthenticated direct private access is denied; staff without permission are denied financial access; only the authorized owner can publish across projects | R, E |
| T12b | Website rules reject non-whitelisted fields and oversized media, and reject writes from non-publishers | R |
| T12c | Unapproved, placeholder, or missing-consent media cannot be published | R, E |

## Data and platform
| # | Test | How |
|---|---|---|
| T13 | Demo isolation: no demo records in production data, reports or exports | E, M |
| T14 | Exports reconcile to the ledger; the "Verify balances" tool is clean | U, E |
| T15 | Backup and restore into a scratch project: record counts and every account balance match | M (scripted) |
| T16 | Android PWA: install, offline shell, update prompt, share PDF, camera upload | D |
| T17 | Image limits enforced; caching (repeat visit downloads nothing); measured bandwidth per visit | D, M |
| T18 | Quota behavior observed on the Usage dashboard (P0 spike) | M |
| T19 | Accessibility: WCAG AA contrast, 48 px targets, screen-reader labels; Lighthouse 90+ | M |
| T20 | Desktop layouts for Studio, reports and statements | M |

## Mobile testing without an Android device (approved approach)
| Method | Cost | Covers |
|---|---|---|
| Automated Playwright runs with Pixel and Galaxy device profiles (Claude runs these and sends screenshots) | Free | Layout, touch targets, flows, accessibility checks |
| Chrome DevTools device mode on Katie's computer | Free | Quick visual review |
| **Android Studio emulator** (free, Windows or Mac) with a Google Play system image | Free | PWA install, standalone mode, Google sign-in in the installed app, share sheet, offline mode, file and photo picker |

**Tests that need a physical Android phone** (at handoff, ideally Esther's own):
1. Real camera capture and upload of full-size phone photos (T16, T17)
2. Performance on a mid-range phone over weak cellular signal at the barn
3. Real-world ergonomics: outdoor glare, one-handed use

Everything else can be done with the emulator.
