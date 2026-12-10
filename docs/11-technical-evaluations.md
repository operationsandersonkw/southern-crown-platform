# Technical Evaluations (requested Dec 10, 2026)

> **Status after the full-brief review:**
> - §2 (two projects): **approved (D16)**.
> - §3 (images): **conditionally approved (D18)**, pending the P0 spike.
> - §4: **email inquiries approved (D17)**. The protected form is **not built**; it is recorded as a future enhancement only.
> - §5: approved and moved to `12-handoff-plan.md`.
> - All capacity figures are estimates, not guarantees.
> - Cross-project publishing security is now in `02` §4 (D22).

**Verification note.** The Firebase and Google Cloud documentation sites could not be opened directly from the build environment. The facts below come from web searches that quoted the official pages (sources are listed at the end). Items marked **[verify]** are confirmed in the Phase 0 spike, against the real project and its Usage dashboard, before anything depends on them.

---

## 1. Free-tier quota behavior (corrects the earlier architecture doc)

| Product | Spark allowance | Window | What happens when it's exceeded |
|---|---|---|---|
| Firestore document reads | 50,000 | Daily, resets about midnight Pacific | **Reads** fail with `RESOURCE_EXHAUSTED` until the reset. Writes and deletes are separate counters **[verify that they keep working]**. |
| Firestore writes | 20,000 | Daily | Writes fail until the reset. |
| Firestore deletes | 20,000 | Daily | Deletes fail until the reset. |
| Firestore stored data | 1 GiB | Total, not a rate | Writes that would add data are expected to fail **[verify]**. Reads continue. |
| Firestore outbound transfer | 10 GiB | **Monthly** | **Behavior not documented [verify]**. Planned for as if Firestore stops answering for the rest of the month. |
| Hosting data transfer | 10 GB (shown in the console as "360 MB/day", which is just 10 GB spread over the shortest month) | **Monthly** | After a short grace period **the sites are disabled until the start of the next month**. This is the most severe failure. |
| Hosting storage | 10 GB | Total | **New deploys are blocked.** Live sites keep working. Fix by deleting old releases (we will set release retention). |
| Auth: new accounts | 100 per hour per IP address | Rolling hour | Sign-ups from that IP are throttled. |
| reCAPTCHA (App Check) | 10,000 assessments, no billing account needed (Essentials tier) | **Monthly** (per organization; ours has no organization) | Assessments **return errors** for the rest of the month. On Spark, only four score thresholds are offered (0.1/0.3/0.7/0.9). |
| Cloud Storage for Firebase | **Not available.** New default buckets need Blaze (since Oct 30, 2024), and Spark projects lost access to existing buckets on Feb 3, 2026. | — | — |

**Corrections to my earlier docs.**
- I said exceeding a quota "pauses the site until midnight". That is wrong for Hosting and Firestore outbound transfer: both are **monthly**, and a Hosting overrun **disables the website until the 1st of the next month**.
- Firestore quotas are **per operation type**, not one switch for the whole project.
- **Spark still never bills.**

**What this means for the design.** One project shared by the public website and Esther's business app links their fates: a scraper or a traffic spike on the website could use up Firestore reads or transfer that Esther needs to record lessons. → **Decision D16 (below): two Firebase projects.**

---

## 2. Proposed D16: two Firebase projects, not one

| Project | Holds | Who can reach it |
|---|---|---|
| **SCE Business** (private) | Clients, horses, money, expenses, settings, private media, **the website drafts and preview** | Allowlisted signed-in users only. Nothing is public. |
| **SCE Website** (public) | Published content, published images, inquiries (if enabled), site mode | Public read of published content only |

- **Publishing:** Esther presses Publish in the business app, which copies the approved content and images into the Website project. The app connects to both projects; Esther signs in once with Google and the second sign-in happens silently. Website project rules allow writes only from her allowlisted account.
- **Benefits:**
  - Public traffic, abuse or a quota overrun **cannot** touch business data or business quotas.
  - The security boundary is a separate project, so a rules mistake on the public side cannot expose a client record.
  - The private preview stays in the business project, so draft content is never in the public project at all.
- **Cost:** two projects to set up and hand over. That adds about half a day of work and one more console step at handoff. There is no money cost.
- This still delivers the approved "separate hosting sites": the website runs on the Website project and the app on the Business project.

---

## 3. Photo storage

**Firestore limits that apply:**
- Maximum document size: 1 MiB (1,048,576 bytes)
- Sustained writes to one document: about 1 per second
- Firestore's `Bytes` type stores binary data without base64's 33% size overhead

**Design:**
- **Images are separate from content.**
  - `media/{id}`: small metadata only (alt text, caption, photographer, consent fields, size, version, available variants).
  - `mediaBlobs/{id}_{variant}`: one document per image size, holding the image bytes.
  - Page content refers to images by `mediaId` only. Loading or editing page text never downloads image data.
- **Sizes are created on the phone at upload.** Raw photos are never uploaded.

  | Variant | Long edge | Format | Target size | Cap (rules) |
  |---|---|---|---|---|
  | `thumb` | 480 px | WebP q≈0.75 | 25–50 KB | 150 KB |
  | `medium` | 1200 px | WebP q≈0.80 | 100–200 KB | 400 KB |
  | `large` (hero and full-screen only) | 2000 px | WebP q≈0.82 | 250–450 KB | 800 KB |

  - JPEG is the fallback where a browser can't create WebP. Android Chrome can.
  - Each variant fits in one document, so no chunking is needed.
- **Upload limits:**
  - Accepts a source photo up to 30 MB. It is processed on the phone, so this costs nothing to upload.
  - The public library is capped at 250 images, about 150 MB including all sizes.
  - Private media (receipts, horse photos) is capped at 1600 px / 300 KB each.
  - Settings shows a storage meter with a warning at 60% of 1 GiB.
- **Quality:** WebP at these settings is visually indistinguishable on phones and laptops, and fine for a photo-led website. It is not an archive: Esther keeps her originals in Google Photos (handoff guide).
- **Caching:**
  - The published site loads **one** manifest document listing each image's id and version.
  - Image sizes are fetched on demand: phones get `medium`, and only the hero gets `large`. Images load lazily as you scroll.
  - Each image is stored in the browser's cache by `id@version`, so returning visitors download nothing again and cost no reads.
  - Changing a photo bumps its version, which replaces the cached copy.
- **Expected cost per visit:**

  | Visit | Firestore reads | Firestore transfer | Hosting transfer |
  |---|---|---|---|
  | First visit, home page on a phone | about 8–12 | about 0.6–0.9 MB | about 0.3–0.4 MB (code, styles, fonts; images never come from Hosting) |
  | Return visit | 1–2 | almost nothing | almost nothing |

  - The binding limit is Firestore's **10 GiB/month transfer**, which allows about **12,000–15,000 first-time visitors a month**, plus unlimited cached repeat visits.
  - Local equestrian sites typically see well under 3,000 a month.
  - Reads (50k/day) are not the constraint.
- **Migration path:**
  - Every image request goes through one `MediaStore` interface: `getUrl(mediaId, variant)`.
  - The current implementation is Firestore-backed. A future one can use Cloud Storage (if Esther ever chooses Blaze) or any static host.
  - Each `media` document records its `backend`, so images can be moved one at a time with no content edits.
  - A "Download all images" export is included either way.

**Recommendation:** proceed with this design. It is sufficient at this business's scale and keeps a clean exit.

---

## 4. Public inquiries

**Threat:** a script submits thousands of fake inquiries. That buries real leads, uses up write and storage quota, and can make Esther's phone unusable.

**Safeguards available on the free plan:**

| Layer | Protects against | Limits |
|---|---|---|
| Separate Website project (D16) | Any effect on business data or quotas | None. This is structural. |
| **App Check** with reCAPTCHA Enterprise, enforced on the Website project's Firestore | Requests not coming from the genuine site in a real browser | 10k assessments/month, and Spark offers only coarse scores. App Check proves a request came from the real site, not that the visitor is honest; a determined attacker driving a real browser can still pass. If the monthly allowance runs out, all requests fail, so the token lifetime is set to the maximum to keep checks to about one per device. **[verify maximum lifetime]** |
| Anonymous sign-in on submit, plus rules that allow one inquiry per identity per 10 minutes | Rapid repeats from one browser | A new identity is possible, but Auth limits new accounts to 100/hour per IP. |
| A daily cap counter in the same write batch, which rules require to stay under 40/day | Floods: storage and Esther's inbox stay bounded | Once a flood hits the cap, genuine inquiries are blocked for the rest of that day, and the form falls back to email or phone. |
| Field types, length limits and a honeypot field, all checked in rules | Junk and naive bots | Basic only |
| Admin-side "Mark spam / delete all from today" | Cleanup | Manual |

**Assessment:** together these are reasonable for a small barn, but they do not *guarantee* resistance to a determined attacker, and the App Check monthly allowance is a single point of failure. That matches your condition: "if adequate protection is not feasible, use an email-based inquiry workflow initially."

**Recommendation (proposed D17):**
- **Launch with email inquiries.**
  - "Schedule a visit" and "Ask about lessons or boarding" buttons open Esther's email app with the subject and a short form already filled in (rider level, interest, best time to call).
  - Alongside: tap-to-call, tap-to-text, and a link to her Facebook Messenger.
  - The address is already public on Facebook. There is nothing to abuse, no quota risk, and no third party.
- **The protected in-app form is not built** (Katie's instruction, Dec 10). The layers above are recorded for a future enhancement.
- **No paid or third-party form relay** (Formspree, Web3Forms and similar), because it would send visitor data to an outside company. It stays listed as an option for later.

---

## 5. Ownership and access transfer (no accounts in Esther's identity)

Principles:
- Nothing is created in Esther's name, with her personal information, or with terms accepted on her behalf.
- Nothing touches your personal accounts or any Anderson Real Estate Group project.

**Build period:**
1. **You** create a new **custodian Google account** for this project only, as yourself.
   - Neutral name, for example "SCE Platform Build". Not Esther's name and not presented as her.
   - Protected by 2-step verification with a passkey or security key.
   - Recovery points to you temporarily.
   - You accept Google, Firebase and GitHub terms for it as yourself, the builder.
2. The custodian creates:
   - both Firebase projects on Spark (no billing account is ever created or linked)
   - a GitHub account or organization with a **private** repo
3. The only business information used is what is already public (Facebook) or what you supplied. Demo data is fictional. No real client data goes in before Esther does it herself.
4. The Firebase web config keys are public by design. There are no server secrets. Deploys run from the builder's machine signed in as the custodian; no long-lived CI tokens.

**Handoff, done with Esther, on her own devices:**
1. Esther signs in with **her own** Google account. You invite her as **Owner** of both Firebase projects; she accepts the invitation and the terms herself.
2. In the app, she becomes `owner`, and the custodian's app role is removed.
3. Repo:
   - Esther creates her own GitHub account (or names a trusted developer), and the organization or repo is transferred to it.
   - If she doesn't want GitHub, she receives a full source archive and the repo stays private, with her listed as owner once she's ready.
4. The custodian is **removed** from both Firebase projects' IAM (Owner access is removed last, after Esther's ownership is confirmed).
5. The custodian account is then either deleted or, if Esther wants it as a break-glass backup, its recovery details are changed to hers and its credentials handed to her in person.
6. The brand files, documentation, backups and the printed quick-start card are delivered to her.
7. A checklist records each step with dates (`09-handoff.md`, written later).

---

## Sources (found by web search; direct fetch was blocked from this environment)
- Firebase pricing plans: https://firebase.google.com/docs/projects/billing/firebase-pricing-plans
- Firestore usage and limits: https://firebase.google.com/docs/firestore/quotas
- Firestore error codes: https://docs.cloud.google.com/firestore/docs/understand-error-codes
- Hosting usage, quotas and pricing: https://firebase.google.com/docs/hosting/usage-quotas-pricing
- Cloud Storage changes FAQ: https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024
- Auth limits: https://firebase.google.com/docs/auth/limits
- reCAPTCHA billing: https://docs.cloud.google.com/recaptcha/docs/billing-information
- reCAPTCHA tiers: https://docs.cloud.google.com/recaptcha/docs/compare-tiers
- App Check reCAPTCHA Enterprise provider: https://firebase.google.com/docs/app-check/flutter/recaptcha-enterprise-provider
