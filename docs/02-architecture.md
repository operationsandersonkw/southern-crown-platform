# Architecture (Proposed)

> **Superseded in part by `11-technical-evaluations.md`:**
> - quota behavior (§5 below is corrected there)
> - two Firebase projects instead of one (proposed D16)
> - the image design
> - email-first inquiries (proposed D17)

## 1. Verdict on the preferred stack

React + TypeScript + Vite + Firebase Auth + Firestore + Firebase Hosting + PWA + client-side PDF/Excel works on Spark, **with four adjustments**:

| Area | Problem on Spark | Proposed answer |
|---|---|---|
| Image storage | Cloud Storage for Firebase needs Blaze for new projects (since late 2024; existing Spark buckets lost access in 2026). | Photos are resized and compressed in the browser (WebP, ~1600px max, about 150–350 KB each) and stored as chunked documents in Firestore. Public pages show approved images only. Size is capped in rules. A gallery of about 150 photos uses roughly 50 MB of the 1 GiB quota. Brand and logo assets ship in the build. |
| Inquiry form | No Cloud Functions, so no server-side validation, email or SMS. | The form writes straight to a create-only `inquiries` collection. Rules validate field types and lengths and block reading. A honeypot field and client throttling cut spam. Esther sees an unread badge in the app. **No email notification** without a paid or third-party service (see Known Limitations). |
| Backups | Managed Firestore export/import and PITR need Blaze. | An owner-only "Back up now" button downloads a complete JSON snapshot plus an Excel workbook. "Restore from backup" re-imports it. The app reminds Esther when the last backup is more than 30 days old. |
| Recurring jobs | No scheduler on Spark. | Monthly board invoicing is a guided one-tap "Generate December board invoices" with a preview first. It is never automatic. |

Everything else (Auth, Firestore, Hosting, custom domains, multiple Hosting sites) is free on Spark.

## 2. Topology

```
GitHub repo (new, independent)          Firebase project: southern-crown-* (Spark)
└── monorepo                             ├── Hosting site A: public website
    ├── apps/site   (Vite, public)  ───▶ │     <project>.web.app → later www.<domain>
    ├── apps/admin  (Vite, PWA)     ───▶ ├── Hosting site B: management app
    ├── packages/shared (types,          │     <project>-admin.web.app → later app.<domain>
    │    brand tokens, money utils)      ├── Firestore (rules-enforced)
    └── firestore.rules + tests          └── Authentication (Google sign-in + allowlist)
```

Why two Hosting sites instead of one app with an `/admin` route:
- Public visitors never download admin code.
- Each site gets its own PWA manifest and service-worker scope, so the "Southern Crown" app icon opens straight into management.
- A custom domain later maps `www` to the site and `app` to admin, with no rebuild.
- Each site can be redeployed on its own.

## 3. Security model

- **Authentication**: Google sign-in, since Esther already uses Gmail. Email and password is a fallback. Signing in does not grant access by itself. A user needs an active doc at `users/{uid}`, and only the owner can write those.
- **Authorization**: Firestore rules read `users/{request.auth.uid}` for role and permissions: `finance`, `lessons`, `horses`, `website`, `inquiries`, `exports`. This avoids custom claims, which need the Admin SDK on a server.
- **Data placement follows permissions.** Rules secure whole documents, not fields, so money never sits in operational documents. Horse care lives in `horses`; board rates and charges live in `boardAgreements` and `invoices`.
- **Public read is limited to `sitePublished/*`, `sitePublishedMedia/*` and `siteStatus`.** Nothing else is readable without auth.
- **Private preview**: drafts live in `siteDraft/*` and `siteMedia/*` and need the `website` permission. The admin app renders the real site components against the draft data. Even the deployed public bundle has no content of its own, because it fetches content from `sitePublished`. Before launch that collection is empty and `siteStatus.mode` is `private`, so the public URL only shows a neutral holding page.
- **Site modes**:
  - `private`: neutral holding page, no business details, `noindex`
  - `coming_soon`: branded page with approved details only
  - `published`
  - Going back to unpublished: the owner taps Unpublish, which clears `sitePublished` and switches the mode back.
- **Pre-launch crawler protection**: an `X-Robots-Tag: noindex` header in `firebase.json` plus `robots.txt` disallow. Both are removed by a documented launch step.
- **Rules tests**: `@firebase/rules-unit-testing` on the emulator, run before every deploy. Tests cover anonymous, signed-in-but-not-allowlisted, staff with and without finance, and owner.
- **Audit log**: financial creates, edits and voids write an `auditLog` entry in the same batch. Rules make these entries append-only.

## 4. Front-end

- React 18 + TypeScript + Vite + React Router
- TanStack Query over the Firestore SDK, with Firestore offline persistence so the barn's weak signal is tolerated
- UI is custom components on CSS variables from the brand tokens. No heavy UI kit, to keep the "boutique" look and small bundles.
- Admin layout is mobile-first:
  - Bottom tab bar: Today · Clients · Horses · Money · More
  - Floating "+" quick actions: Record lesson, Record payment, New invoice, Add expense
  - Touch targets at least 48 px, pickers instead of typing, instant local search
- PWA via `vite-plugin-pwa`: installable on Android Chrome, offline shell, update prompt
- PDF: `pdf-lib` (MIT) for invoices, statements and receipts, lazy-loaded
- Excel/CSV: SheetJS CE from the official cdn.sheetjs.com tarball. The npm-registry copy is old and has advisories. It is lazy-loaded.
- Money is stored as **integer cents** and dates as ISO `YYYY-MM-DD` in America/New_York.

## 5. Spark quota check (expected use)

| Resource | Spark limit | Expected |
|---|---|---|
| Firestore reads | 50k/day | Under 3k/day (one admin user, a small public site with cached content) |
| Firestore writes | 20k/day | Under 500/day |
| Firestore storage | 1 GiB | Under 150 MB, including photos |
| Hosting transfer | 360 MB/day | About 1–2 MB per visit, so roughly 200+ visits/day of headroom; photos come from Firestore, not Hosting |
| Firestore egress | 10 GiB/month | Comfortable at local-barn traffic |

**Corrected:** see `11-technical-evaluations.md` §1. Firestore read, write and delete quotas reset daily, one operation type at a time. Hosting transfer and Firestore outbound transfer are **monthly**, and a Hosting overrun disables the sites until the next month. Spark never bills.

## 6. Accounts and ownership plan

1. Create a **dedicated Google account** for the business, for example a new `southerncrown.admin@…` Gmail. Do not use your personal or company account. This account creates and owns the Firebase project and a GitHub account or organization for the repo.
2. You get temporary Owner access to build it.
3. At handoff: add Esther's Gmail as Firebase Owner, make her the in-app `owner`, transfer the repo, give her the dedicated account's credentials and recovery setup, then remove your access. This is documented in `09-handoff.md`.
