# Photo and Document Storage: Options and Recommendation (UR-10)

**Status: recommendation for Katie's decision. Nothing is implemented until approved.**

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

## Sources
- Firebase: Cloud Storage requires the Blaze plan; Spark lost bucket access Feb 3, 2026: https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024
- Google Drive API scopes (`drive.file` recommended, non-sensitive): https://developers.google.com/workspace/drive/api/guides/api-specific-auth
- Drive API authorization overview: https://developers.google.com/drive/about-auth
