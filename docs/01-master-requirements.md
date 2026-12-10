# Master Requirements — Southern Crown Equestrian

Status: **DRAFT — awaiting owner (gift-giver) approval**
Source: Master Development Brief, sections 01–06 (the copy received was cut off partway through section 06, "Public website aesthetic").

## 1. Products

1. **Public website**: a polished hunter-jumper facility site. It stays unpublished until Esther approves it.
2. **Private management platform**: a mobile-first installable PWA that Esther uses on Android.

These two products are fully independent of the ONE platform and all Anderson Real Estate Group infrastructure. They share no Firebase project, repo, auth, database or configuration.

## 2. Hard constraints

| ID | Constraint |
|----|-----------|
| C1 | Runs on the Firebase Spark (free) plan. No billing, Blaze plan, paid APIs, paid email, SMS or payment processing without explicit approval. |
| C2 | No dependence on Cloud Storage for Firebase or Cloud Functions (neither is available on Spark for new projects). |
| C3 | Starts on the Firebase-provided domain. A custom domain can be added later without a rebuild. |
| C4 | The public site cannot be seen before approval. Preview is authenticated and enforced by Firestore rules, not by a hidden URL. |
| C5 | Private data is protected by Firestore security rules. Client-side route guards are only a convenience. |
| C6 | No client login portal in v1. |
| C7 | Everything can be handed to Esther: the Firebase project, hosting, repo, auth admin, data, brand assets and docs. Nothing stays tied to the gift-giver's personal account. |
| C8 | Esther's legal name and legal entity name are unconfirmed. Never assume or publish them. |
| C9 | Facility claims are limited to the confirmed list (§4). Never claim 40 acres, a covered arena, trails or anything else from historical ads. |

## 3. Roles

- **Owner**: full access, including settings, finances, publishing, users, exports and backups.
- **Staff**: disabled by default. Permissions are set per user (lessons, horse care and schedule, and others as needed). Financial access is a separate flag that is off by default.

## 4. Business profile (preloaded, editable in Settings)

| Field | Value |
|---|---|
| Display name | Southern Crown Equestrian |
| Alternate name | Southern Crown Equestrian Center |
| Owner/trainer | Esther Jane |
| Address | 1010 Gray Girls Road, Senoia, GA 30276 |
| Phone | (706) 765-8860 |
| Email | scequestriancenter@gmail.com |
| Facebook | https://www.facebook.com/SouthernCrownEquestrianCenter |
| Type | Hunter-jumper equestrian facility |
| Service area | Senoia, Newnan, Peachtree City, Coweta County and surrounding areas |
| Legal name / entity | **UNCONFIRMED: never published** |

Confirmed facility facts:
- Newly constructed barn
- Larger-than-usual stalls
- Grass riding arena available now
- Second arena under development
- Two full-board openings as of 2026-12-10 (editable availability)
- Facility is growing and being improved
- New boarders and lesson students welcome

Riding program (editable):
- Hunter-jumper instruction for beginner through advanced riders
- Family-oriented environment
- Optional horse showing
- Group lessons
- Parent-child riding
- Gift certificates

## 5. Brand: Equestrian Heritage

Colors:

| Name | Hex |
|---|---|
| Deep Navy | #0F2347 |
| Hunter Green | #3B553F |
| Warm Taupe | #B8A892 |
| Cream | #F7F3EA |
| Classic Gold | #C9A463 |

Fonts (all open-license via Google Fonts, self-hosted):
- **Cinzel**: brand and wordmark
- **Cormorant Garamond**: editorial headings
- **Lato**: body text and the app interface

Website feel: boutique hunter-jumper facility, understated equestrian luxury, established, warm, editorial and photography-driven.

## 6. Inputs received
- Brief §01–06 (cut off in §06)
- Donna's research report (Dec 10, 2026): summarized in `10-research-findings.md`
- Equestrian Heritage brand board (image):
  - Primary crest logo (crown, horse head, scroll leaves)
  - "SCE" monogram secondary mark
  - Gold jumper silhouette
  - The palette above
  - Type: Trajan Pro / Cormorant Garamond / Lato

## 7. Not yet received
- The rest of the brief after §06
- Logo files: vector (SVG/PDF) or high-res transparent PNGs of the crest, the monogram and the jumper silhouette

## 8. Proposed public site map (from the brief and research)
| Page | Notes | Status |
|---|---|---|
| Home | Hero, "New barn open, now welcoming boarders and students", Schedule a visit | |
| About Esther | Bio placeholder until Esther supplies one | |
| Lessons & Training | Beginner→advanced, group, parent-child, show-optional | |
| Boarding & Facility | New barn, oversized stalls, grass arena, "full arena coming", board availability counter | |
| Horse Shows | Program results | Only with consent |
| Gift Certificates | | |
| Gallery | | |
| Contact / Schedule a Visit | Inquiry form | |
| Events (parties, photo sessions) | Secondary menu | Built but **unpublished** (proposed offerings, not current services) |
| "What's new" note | Construction progress | Editable |
