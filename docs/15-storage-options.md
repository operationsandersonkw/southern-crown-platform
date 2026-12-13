# Photo and Document Storage: Options and Recommendation (UR-10)

**Status (Dec 13): proof of concept approved (D60) and built; it runs in the demo project only, with a
test Google account and fictional files. The full storage architecture is committed only after Katie
reviews the results. Website images: evaluation in §6; not committed.**

## Requirements
Horse profile pictures and galleries; vaccination, Coggins, vet and other care documents; business
logo; approved public website photos; later, owners seeing their own horses' shared items.
**$0 recurring.** No billing without approval. No public links for private records. No large files in
Firestore. Public website assets stay separate from private business records.

## What is ruled out, and why
| Option | Why not (today) |
|---|---|
| **Firebase Storage** | Requires the paid **Blaze** plan. Since Feb 3, 2026, Spark projects have no Cloud Storage access at all. Blaze has a free allowance, but it requires a billing account, which is not approved. |
| Firestore for photos/documents | Ruled out by Katie: no large files in Firestore. Also limited to 1 GiB on Spark. |
| Cloudflare R2, Backblaze B2, Supabase, etc. | They add another vendor and another account to hand over. Most need a payment card on file or a server to sign requests, and we have no server on the free plan. Supabase free projects pause when idle. |
| Shared/"anyone with the link" Google Drive links | Violates "no public links for private records". |

## Recommendation: two stores, kept separate

### 1. Private records → the business's own Google Drive (custodian account)
- **Where:** a "Southern Crown Records" folder in the business Google account (the custodian account, transferred to Esther at handoff). Subfolders are created by the app, one per horse.
- **Access:** files are **Restricted** (no link sharing), owned by the business account. The app uses Google's narrowest Drive permission, `drive.file`: it can see **only files it created**, never the rest of the Drive. Google classifies this as non-sensitive, which keeps app review light.
- **Firestore holds only small metadata:** which horse, document type, expiry date, and whether it is shared with the owner. It stores the Drive file ID, not the file.
- **Capacity:** 15 GB free, shared with that account's Gmail and Photos. That's about 15,000 phone photos at roughly 1 MB after the app shrinks them on the phone, or many thousands of PDFs. Google One storage can be bought later if ever needed. It is optional and separate from Firebase billing.
- **Upload experience:** take or choose a photo; the app shrinks it on the phone, then uploads it straight to Drive. Viewing works the same way: the app fetches the image with the signed-in user's permission.
- **Ownership transfer:** the files belong to the business Google account, so they go with it at handoff. Nothing is tied to Katie.
- **Backups:** Google Takeout can download the whole folder at any time. The Data & Backups export can include a list of every file (UR-3.11).
- **Mobile:** standard Google sign-in, which works in Safari and Chrome and in the installed app.

**Limitations (please weigh these):**
1. **Each device must be authorized for Drive** with a Google sign-in. Browser apps get access that lasts about an hour and is then renewed quietly. Occasionally Google shows a quick "continue" prompt. It is not a password re-entry, but it is an extra tap now and then.
2. **Staff photo access** requires sharing the folder with each staff member's Google account. The app can do that for the owner from inside the app. It stays restricted to named people, with no links.
3. **Future boarder portal:** with no server, an owner seeing a shared photo means the app grants that owner's Google account read access to that one file. It still uses no public links. It works, but owners would need a Google account. A paid server could remove that need later, only if ever approved.
4. **Speed:** images come from Drive, not a content delivery network, so the app will keep small thumbnails cached on the device.
5. **One-time setup (Katie, about 10 min):**
   - enable the free Google Drive API in the business project;
   - set up the Google sign-in consent screen ("Southern Crown");
   - create a web client ID.

### 2. Public website photos → the website project (separate), small optimized images only
- Only photos with **owner approval, photographer permission and, where minors appear, parent consent** are published, and only at publish time (already enforced in rules).
- The app makes web-ready versions on the phone (WebP: small ≈ 40 KB, medium ≈ 120 KB, large ≈ 250 KB) and writes them to the **website project**, never the business project. This keeps public and private completely apart.
- **Tension to resolve:** this keeps small web images in the *website project's* Firestore. That is the only $0 way to serve public images without billing. Drive can't serve public images without public links, and Hosting can only be updated by a code deploy.
- Proposed limits: at most about 60 published photos, each version capped at 250 KB, so roughly 30 MB of a 1 GiB allowance. Originals stay in Drive.
- If Katie prefers **no images in any Firestore**, the alternative is to publish website photos through the GitHub deploy pipeline. It works, but each photo change becomes a deploy step that Katie or Claude runs, not something Esther can do alone.

### 3. Logo
A logo is small (well under 100 KB). Store it in Drive (private master). Publish the approved web copy with the website photos, and embed it in invoices and PDFs at generation time.

## Decision needed
1. Approve **Google Drive (custodian account, `drive.file`, restricted)** for private photos and documents?
2. Approve **small optimized website photos in the website project** (caps above), or prefer the deploy-pipeline alternative?
3. When approved: Katie does the one-time Drive API setup (step-by-step checklist to follow), and a short technical spike runs first. The spike checks iPhone Safari and the installed-app behavior, how often the Drive "continue" prompt appears, and upload speed on LTE. Results come back before the full build.

## 4. Proof of concept (approved Dec 13, D60)
**Where:** demo app → More → **Storage test (demo only)**. It is never part of the business app; a build
check fails the business deploy if it is. Uses the demo project's own Google client and a **test Google
account**: no real files and no account of Esther's.

**What it does**
- Connects Drive with the narrow `drive.file` permission, separate from the app's own sign-in.
- **Take a photo** (opens the camera), **Choose photos** (library, several at once), **Add a PDF** (up to 25 MB).
- Photos are corrected for rotation and resized on the phone (longest side 2048 px; a 400 px preview is
  made too) and re-encoded as WebP, or JPEG where the browser can't make WebP. Re-encoding also
  **removes location data** that phones embed in photos.
- Uploads are resumable: if the connection drops, the upload continues from where it stopped.
- Files go into one private folder the app creates. Nothing is link-shared. The listing reports
  whether every file is owned by the connected account.
- Previews are kept on the device after the first load. Both times are measured, and Drive's own
  generated preview can be compared with ours.
- PDFs are tested three ways: open in a new view, save a copy, show inside the app.
- **Connection persistence:** every open of the screen silently tries to reconnect and records how
  many hours have passed since the last connection, so a next-day check shows whether Google asks again.
- A device line records phone type, browser, whether it's the installed app, and the connection type.
- A yes/no checklist of what the tester saw, and **Share or copy results** as plain text. The results
  contain no tokens, passwords or account names.

**Test matrix (Katie, after Assignment 5)**
| Device | Browser tab | Installed app | Next-day check |
|---|---|---|---|
| **Android (Esther's primary)** | Chrome | Home-screen app | ✔ |
| iPhone | Safari | Home-screen app | ✔ |
| Computer | Chrome or Edge | n/a | optional |
Each run covers: camera photo, two library photos, one PDF, previews after reloading, opening each
file, one upload with Wi-Fi off partway through (mobile data on), and the website photo test (§6).

**Passes if:** uploads and viewing work in both the tab and the installed app on Android and iPhone;
photos look right; previews appear quickly on the second visit; a dropped connection recovers on its
own; Google does not ask again more than about once a day; it feels like part of the app.

**Built so far (tested here, not yet on real phones):** unit tests for the Drive layer (folder lookup,
bearer token, resume after a dropped connection from Drive's reported byte, no retry when Drive refuses,
retry limit, listing and ownership); the screen tested end to end with on-device test storage (photo,
PDF, previews, viewer, delete, website test). Google's own sign-in can't be reached from the build
machine, so the real Drive connection is first exercised on Katie's phones.

**Ownership (Esther owns and keeps control):** files belong to the Google account that connects.
For the real build that is the business Google account, which is transferred to Esther. If staff
ever upload with their own Google accounts, those files would belong to them. So the plan is that the
owner's account does the uploading, or staff uploads are handed to Esther's ownership. This is
decided before the real build and is noted, not tested, in the proof of concept.

## 5. Keeping future access flexible (no permanent Google-account requirement)
Screens and records never use Drive directly. A horse photo or a Coggins record stores a `FileRef`
(provider, the provider's file id, type, size, preview id), and the app opens files through one
`FileStore` interface. That keeps these routes open without changing any horse, care or portal data:
- **Owner-held connection (now):** only the business account talks to Drive. Staff and boarders never
  need their own Drive access for what is uploaded through the owner's account.
- **Shared previews in the app's own database (option, needs Katie's approval):** a small preview
  (under about 15 KB) of an item Esther has shared could live with the record, so a boarder sees it
  through ordinary security rules with no Google account. Full-size files would still come from Drive.
  This would be small images in Firestore, so it is not done without approval.
- **A small free file gateway (future option):** a free-tier serverless function (for example
  Cloudflare Workers' free plan, no card required) could check the app's own sign-in and stream only
  the files a person is allowed to see, so no boarder ever needs Google. It adds one vendor account. It
  would be proposed only when the portal is built, and only within $0.
- **Firebase Storage**, if billing is ever approved: the same `FileRef` gains a new provider value.
Esther never manages folder permissions by hand in any of these: the app decides access from its own
sharing settings (`sharing: barn | owner`, D58).

## 6. Public website images: evaluation (UR-10.7, not yet committed)
**Free-plan limits (Spark):** Hosting: 10 GB stored, 360 MB/day transfer. Firestore: 1 GiB stored,
50,000 document reads/day, 10 GiB/month outbound, 1 MiB per document. Over a limit on Spark, the
service pauses until the daily or monthly reset; nothing is ever charged.

**Capacity:** 60 published photos × three sizes (about 40 + 120 + 250 KB) ≈ 25 MB. That's trivial for
either option.

**Traffic:** a first visit to a photo-rich page loads about 1 MB of images (one large banner, six
medium photos).
| | Hosting (web server + Google edge cache) | Firestore (website project) |
|---|---|---|
| New visitors/day before the free limit | about 300 (repeat visitors load from their browser cache) | about 200 (images travel encoded, about a third larger, and are re-downloaded every visit) |
| First image on screen | Immediately: plain web image | After the database library (about 100 KB of code) loads and the query returns |
| Quality options | Several sizes and formats (WebP/AVIF), chosen by the browser for each screen | Only the sizes the phone made; no size selection by the browser |
| Link previews (Facebook, texts) and Google image search | Yes: images have addresses | No: images have no address |
| Publishing | Needs a deploy step (see below), so photos go live within about an hour | Instant when Esther publishes |
| Moving parts | A scheduled publish job | None beyond today's design |

**What "a deploy step" means at $0:** with no server, Esther's Publish button can't start a deploy
directly without putting a credential in the browser, which is not acceptable. Instead, a scheduled
GitHub job would check for approved publish requests (about every hour from 6 am to 10 pm, roughly
500 of the free 2,000 private-repository minutes per month). It would optimize the photos into
several sizes and deploy them to the website project's Hosting. The job gets the approved photos
either from a "Website photos" folder that the app shares automatically with the job's keyless
identity, or from a temporary staging copy that is deleted after the deploy.

**First live measurements (Dec 13, GitHub's servers loading the deployed demo with phone browser engines; data-centre network, so real phones on mobile data will be slower):**
| Same 300 KB photo | iPhone engine (WebKit) | Android engine (Chromium) |
|---|---|---|
| Hosting, first load in the area | 86–106 ms | 79–87 ms |
| Hosting, from Google's edge cache | 7–14 ms | 8 ms |
| Firestore | 115–119 ms | 68–85 ms |
Edge-cached Hosting is roughly 10× faster than Firestore once a photo has been viewed nearby, which is the
normal case for a small business site.

**Measured on real phones:** the proof of concept's **Website photo speed** test loads the same
300 KB photo from Hosting (cold and edge-cached) and from Firestore on the tester's own connection.

**Leaning (to confirm after the phone measurements):** Hosting, via the scheduled publish job, for
quality, speed, link previews and search. The cost is about an hour's delay before new photos appear.
If instant photo publishing matters more, the Firestore option stays available within the caps in §2.
A hybrid is also possible (instant via Firestore, replaced by Hosting copies when the job runs), but it
is the most complex. Nothing is built until Katie chooses.

## Sources
- Firebase: Cloud Storage requires the Blaze plan; Spark lost bucket access Feb 3, 2026: https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024
- Google Drive API scopes (`drive.file` recommended, non-sensitive): https://developers.google.com/workspace/drive/api/guides/api-specific-auth
- Drive API authorization overview: https://developers.google.com/drive/about-auth
- Firebase pricing (Hosting 10 GB stored, 360 MB/day; Firestore 1 GiB stored, 10 GiB/month outbound): https://firebase.google.com/pricing
- Google Identity Services token model (short-lived tokens; renewal is what the proof of concept measures): https://developers.google.com/identity/oauth2/web/guides/use-token-model
