# Setup Checklist for Katie

**Never paste passwords, backup codes, recovery codes or service-account keys into any chat (including this one or ChatGPT).** Nothing below needs them. Firebase web configs, project IDs and project numbers are not secrets.

---

## Assignment 1: Custodian account, Firebase projects, GitHub ✅ Done (Dec 12)
- Custodian Google account: southerncrownplatform@gmail.com (owns all three Firebase projects).
- Firebase projects, all on Spark, Firestore Standard, default database, us-east1, production-mode rules, Hosting not set up:

  | Purpose | Project ID | Project number | Sign-in |
  |---|---|---|---|
  | Business platform | `sce-platform` | 1027314633043 | Google (email/password for the owner, if enabled) |
  | Public website | `southern-crown-equestrian` | 525952239413 | Google only |
  | Demo | `sce-demo-2026` | 305091155527 | Google and email/password |

- GitHub: private repository `operationsandersonkw/southern-crown-platform`. Claude has read and write access to this repository only.
- 2-step verification: deferred during development. **Required before any real client or financial data** (Part F).

---

## Assignment 2: Secure the projects and enable keyless deploys ✅ Done (Dec 12)

Katie's report: all parts A–E complete. Claude verified read-only afterwards: every API key refuses other websites and unused APIs; the deployed rules are live (private collections refuse the public; the website's site pointer is readable but empty); authorized domains are the projects' own hosting domains plus localhost. Intentional deviation: the website key also allows `sce-platform.web.app` and `sce-platform.firebaseapp.com` for Website Studio (see Assignment 3, step 1). The original steps are kept below for reference.

Status Dec 12, checked read-only by Claude:
- All three Firestore databases exist and currently **deny all access**. That is safe; nothing can be read or written until the approved rules are deployed.
- Sign-in is only allowed from `localhost`, `*.firebaseapp.com` and `*.web.app`.
- No Cloud Storage bucket exists. Good: Storage is not used.
- **The three API keys are not restricted yet** (Part C).

Do the parts in order. Use a computer, in a private or incognito window signed in **only** as southerncrownplatform@gmail.com.

---

### Part A: Confirm the basics (5 min, console only)
Go to https://console.firebase.google.com. For **each** of the three projects:
1. Click the gear icon, then **Usage and billing**, then the **Details & settings** tab. The plan must say **Spark**. If any project says Blaze, stop and tell Claude.
2. Go to **Firestore Database**. The location shown must be **us-east1**. If it shows anything else, tell Claude.
3. Go to **Authentication**, then **Sign-in method**:
   - `southern-crown-equestrian`: only **Google** is enabled.
   - `sce-demo-2026`: **Google** and **Email/Password** are enabled.
   - `sce-platform`: **Google** is enabled. Email/Password may be enabled.

Write down anything that does not match and send it to Claude.

---

### Part B: Keyless deploy access, in Google Cloud Shell (about 20 min)

This creates, in each project, a service account named `deployer` that can **only** deploy security rules, indexes and (later) website hosting. It cannot read or change client data or user accounts. **No key file is ever created.** Only GitHub Actions running from this repository's `main` branch can use it. It turns on four free Google APIs. **None of this enables billing.**

You will repeat steps B2–B10 three times, once per project, in this order: `sce-demo-2026`, then `sce-platform`, then `southern-crown-equestrian`.

**B1. Open Cloud Shell.** Go to https://shell.cloud.google.com. Make sure the account in the top-right is southerncrownplatform@gmail.com. If asked to authorize Cloud Shell, click **Authorize**.

> If Cloud Shell disconnects or restarts at any point, the variables are lost: start again at B2 for the project you were on. Every step is safe to repeat. If something "already exists", that is fine.

**B2. Choose the project.** For the first round, paste exactly:
```bash
PROJECT=sce-demo-2026
```
(Second round: `PROJECT=sce-platform`. Third round: `PROJECT=southern-crown-equestrian`.)

**B3. Set the remaining variables and select the project:**
```bash
REPO=operationsandersonkw/southern-crown-platform; gcloud config set project "$PROJECT"
```

**B4. Look up the project number and check it:**
```bash
NUM=$(gcloud projects describe "$PROJECT" --format='value(projectNumber)'); echo "$PROJECT = $NUM"
```
Expected: `sce-demo-2026 = 305091155527`, `sce-platform = 1027314633043`, `southern-crown-equestrian = 525952239413`. If it doesn't match, stop.

**B5. Turn on the four free APIs needed for keyless sign-in (takes up to a minute):**
```bash
gcloud services enable iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com firebaserules.googleapis.com
```

**B6. Create the deploy-only service account:**
```bash
gcloud iam service-accounts create deployer --display-name="GitHub deploy (rules/hosting only)"
```
If it says it already exists, continue.

**B7. Give it only the deploy roles (one command; it prints a few lines per role):**
```bash
for ROLE in roles/firebaserules.admin roles/datastore.indexAdmin roles/firebasehosting.admin roles/serviceusage.serviceUsageConsumer roles/serviceusage.serviceUsageViewer roles/firebase.viewer; do gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:deployer@$PROJECT.iam.gserviceaccount.com" --role="$ROLE" --condition=None --quiet > /dev/null && echo "granted $ROLE"; done
```
Expected: six lines starting with `granted`.

**B8. Create the GitHub identity pool:**
```bash
gcloud iam workload-identity-pools create github --location=global --display-name="GitHub Actions"
```

**B9. Trust only this repository's `main` branch:**
```bash
gcloud iam workload-identity-pools providers create-oidc github --location=global --workload-identity-pool=github --issuer-uri="https://token.actions.githubusercontent.com" --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref" --attribute-condition="assertion.repository=='$REPO' && assertion.ref=='refs/heads/main'"
```

**B10. Let that repository act as the deployer:**
```bash
gcloud iam service-accounts add-iam-policy-binding "deployer@$PROJECT.iam.gserviceaccount.com" --role=roles/iam.workloadIdentityUser --member="principalSet://iam.googleapis.com/projects/$NUM/locations/global/workloadIdentityPools/github/attribute.repository/$REPO"
```

**B11. Verify (safe to share the output with Claude):**
```bash
gcloud iam service-accounts keys list --iam-account="deployer@$PROJECT.iam.gserviceaccount.com" --managed-by=user; gcloud iam workload-identity-pools providers describe github --location=global --workload-identity-pool=github --format='value(attributeCondition)'
```
Expected: the key list is **empty** (`Listed 0 items.`), and the second line shows the condition naming `operationsandersonkw/southern-crown-platform` and `refs/heads/main`.

Now go back to **B2** for the next project. After all three, continue to Part C.

---

### Part C: Restrict the three API keys (about 10 min, console)
Go to https://console.cloud.google.com/apis/credentials. Use the project picker at the top to select each project in turn. Click the key named **Browser key (auto created by Firebase)**.

1. Under **Application restrictions**, choose **Websites**, then add these four entries, replacing `PROJECT` with the project ID you are on:
   - `https://PROJECT.web.app/*`
   - `https://PROJECT.firebaseapp.com/*`
   - `http://localhost:5173/*`
   - `http://localhost/*`
2. Under **API restrictions**, choose **Restrict key** and tick only:
   - **Identity Toolkit API**
   - **Token Service API**
   - **Cloud Firestore API**
3. Click **Save**. Changes can take up to 5 minutes.

If a project has more than one key, restrict each Firebase browser key the same way, and tell Claude their names. Then tell Claude "keys restricted"; Claude re-runs the check that currently shows them as unrestricted.

---

### Part D: Two marker documents (5 min, console)
These tell the app which environment it is in. The app can never write them; only you can, in the console.

1. https://console.firebase.google.com → **sce-platform** → **Firestore Database** → **Start collection**.
   - Collection ID: `settings` → Next
   - Document ID: `environment`
   - Field: `kind`, type **string**, value `production` → Save
2. Same in **sce-demo-2026**, but value `demo`.
3. Nothing in `southern-crown-equestrian`.

The console is not limited by security rules, so this works before and after Part E.

---

### Part E: Deploy the approved security rules (after Claude confirms `main` is ready)
Do this before anyone signs into the app with real data.
1. Go to https://github.com/operationsandersonkw/southern-crown-platform/actions.
2. In the left list, click **Deploy** (formerly "Deploy Firestore rules"), then **Run workflow** (right side).
3. Branch: **main**. Which Firebase project: **demo**. What to deploy: **rules**. Click **Run workflow**. Leaving either box on "(choose)" refuses to deploy.
4. Wait for the green check (about 2 minutes). If it turns red, open it and send Claude the last 20 lines of the failed step. Nothing secret appears there.
5. Repeat for **business**, then **website**.

A deployment always requires choosing a project; there is no default.

---

### Part F: Before real client or financial data (not now)
1. Turn on **2-Step Verification** for southerncrownplatform@gmail.com (myaccount.google.com/security), add a passkey or security key, and store backup codes offline.
2. Turn on 2-step verification for your GitHub account.
3. Google Analytics: in **sce-platform**, gear icon → **Project settings** → **Integrations** → **Google Analytics** → **Unlink**, if it is linked. The app never initializes Analytics.
4. Owner invitation for Esther and the website publisher entry: Claude will give exact steps when the app is ready to use.

---

## Assignment 3: Studio sign-in domain and your demo login (about 10 min)

**1. Let Website Studio sign in to the website project (console).**
https://console.firebase.google.com → **southern-crown-equestrian** → **Authentication** → **Settings** tab → **Authorized domains** → **Add domain**, twice:
- `sce-platform.web.app`
- `sce-platform.firebaseapp.com`

Why: Studio runs inside the private platform (`sce-platform.web.app`) and signs in to the website project to publish. Your API key change allows the requests; this allows the sign-in itself. Nothing becomes public, and only accounts listed as publishers (set later, in the console only) can write to the website.

Do **not** add business origins to the demo project. The demo never talks to the business or website projects, and that isolation is deliberate (the demo build contains neither configuration; checked automatically on every deploy).

**2. Invite yourself as the demo owner (console).**
https://console.firebase.google.com → **sce-demo-2026** → **Firestore Database** → **Start collection** (or open `invitations` if it exists):
- Collection ID: `invitations`
- Document ID: the Google account email you will use, **all lowercase** (suggested: southerncrownplatform@gmail.com, so the demo is not tied to a personal account)
- Fields:
  - `role` (string) = `owner`
  - `permissions` (array) = leave empty
  - `status` (string) = `pending`
- Save.

**3. Try the demo on your Android phone (after Claude says the demo is deployed).**
1. Open https://sce-demo-2026.web.app in Chrome and choose **Continue with Google** with the invited account.
2. Tap **Accept invitation**, then **Get started**.
3. Go to **More** → **Add sample data**. It takes about half a minute. Everything it adds is fictional.
4. Optional: Chrome menu → **Add to Home screen** to install it like an app.
5. Tell Claude: signed in yes/no, sample data yes/no, and anything that looked wrong (a screenshot is fine; sample data contains no real information).

## Assignment 4: One-tap demo housekeeping (about 5 min)

- ✅ **Demo environment marker** fixed by Katie (Dec 13): `settings/environment` with `kind: demo`. Claude verified it from outside.
- ✅ **Anonymous sign-in** switched on in the demo project only (Dec 13). Claude verified a visitor sign-in works.

✅ **Daily demo cleanup set up by Katie (Dec 13).** First dry run passed the same day (signed in; nothing old enough to delete yet); daily runs at 3:17 am Eastern are on.

**Daily demo cleanup: one-time access step (done; kept for reference).** The cleanup is automatic and already scheduled; it needs a
demo-only keyless identity that only the project owner can create. In **Google Cloud Shell**, signed in as
the custodian account with `sce-demo-2026` selected, paste this whole block. It needs no copy of the
repository; it is the same as `deploy/setup-janitor.sh`, and it stops without changing anything if the
project is not the demo.

```bash
bash <<'SCE'
set -euo pipefail
PROJECT=sce-demo-2026
REPO="operationsandersonkw/southern-crown-platform"
[ "$(gcloud config get-value project 2>/dev/null)" = "$PROJECT" ] || gcloud config set project "$PROJECT" >/dev/null
[ "$(gcloud config get-value project 2>/dev/null)" = "$PROJECT" ] || { echo "Stopped: the selected project is not $PROJECT."; exit 1; }
NUM=$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')
[ "$NUM" = "305091155527" ] || { echo "Stopped: unexpected project number $NUM."; exit 1; }
gcloud iam workload-identity-pools describe github --location=global --format='value(name)' >/dev/null \
  || { echo "Stopped: the GitHub sign-in pool is missing in $PROJECT (Assignment 2, Part B)."; exit 1; }
# Free APIs the keyless sign-in and the cleanup use (no-ops if already on).
gcloud services enable iamcredentials.googleapis.com sts.googleapis.com identitytoolkit.googleapis.com firestore.googleapis.com
SA="demo-janitor@$PROJECT.iam.gserviceaccount.com"
gcloud iam service-accounts describe "$SA" >/dev/null 2>&1 || \
  gcloud iam service-accounts create demo-janitor --display-name="Demo cleanup (visitor sandboxes only)"
for ROLE in roles/datastore.user roles/firebaseauth.admin roles/serviceusage.serviceUsageConsumer; do
  gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$SA" --role="$ROLE" --condition=None >/dev/null
done
gcloud iam service-accounts add-iam-policy-binding "$SA" --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/$NUM/locations/global/workloadIdentityPools/github/attribute.repository/$REPO" >/dev/null
KEYS=$(gcloud iam service-accounts keys list --iam-account="$SA" --managed-by=user --format='value(name)')
[ -z "$KEYS" ] || { echo "WARNING: user-managed keys exist on $SA - delete them"; exit 1; }
echo "Roles held by demo-janitor in $PROJECT:"
gcloud projects get-iam-policy "$PROJECT" --flatten='bindings[].members' --filter="bindings.members:serviceAccount:$SA" --format='value(bindings.role)'
# Optional tidy-up: remove the misspelled marker document if it is still there (harmless if absent).
curl -s -o /dev/null -X DELETE -H "Authorization: Bearer $(gcloud auth print-access-token)" \
  "https://firestore.googleapis.com/v1/projects/$PROJECT/databases/(default)/documents/settings/envrionment" || true
echo "Done. No keys exist. Tell Claude; it will run a dry run of the cleanup from GitHub."
SCE
```

Then tell Claude. Claude runs a **dry run** from GitHub (it only reports what it would delete) before the
first real daily run (3:17 am Eastern).
- What it deletes: visitor demos and throwaway visitor sign-ins **unused for 7 days**. Never invited users,
  never the shared demo records, never anything outside the demo project. See D55.
- Cost: none. It uses free GitHub minutes and the demo project's free Firebase allowance.

## Assignment 5: Storage test setup, demo project only (about 15 min, console)
Approved Dec 13 (D60). This touches **only `sce-demo-2026`**. Nothing is enabled in the business or
website projects, and no billing is involved: the Drive API is free.

**Before you start:** create or choose a **test Google account** (a new free Gmail is ideal) to hold the
fictional test files. Don't use Esther's account or your own.

1. Open https://console.cloud.google.com and select project **sce-demo-2026** at the top. Check the
   project name before every step.
2. **APIs & Services → Library →** search "Google Drive API" **→ Enable.**
3. **Google Auth Platform** (called "OAuth consent screen" in some layouts):
   - **Branding:** app name `Southern Crown (Demo)`; support email = the custodian account. Save.
   - **Audience:** User type **External**; leave it in **Testing**. Under **Test users**, add the test
     Google account (plus any other test accounts you'll use on the iPhone).
   - **Data access → Add or remove scopes:** tick `.../auth/drive.file` ("See, edit, create and delete
     only the specific Google Drive files you use with this app"). Save. Don't add any broader Drive scope.
4. **Clients → Create client →** Application type **Web application**, name `Storage test`.
   - **Authorized JavaScript origins:** `https://sce-demo-2026.web.app` and `https://sce-demo-2026.firebaseapp.com`.
   - Leave redirect URIs empty. **Create.**
5. Copy the **Client ID** (it ends in `.apps.googleusercontent.com`). It is not a secret: you can
   paste it to Claude, and it goes into the test screen.
6. On each device (Android first): open https://sce-demo-2026.web.app → **Explore the demo** →
   **More → Storage test (demo only)**. Paste the client ID, tap **Connect Google Drive**, and choose the
   **test account**. Google warns that the app isn't verified; that's expected while it's in Testing.
   Tap **Continue**.
7. Run the checks in `docs/15-storage-options.md` §4: camera photo, library photos, a fictional PDF,
   Wi-Fi off partway through an upload, reopen the screen, the website photo test, then the yes/no
   list. Repeat in the **installed app** (Add to Home screen), and again the **next day**.
8. Tap **Share or copy results** and send them to Claude, one message per device.

To undo at any time: delete the client in step 4, or disable the Drive API.

## What to send Claude when you finish
- Part A: "all match", or what differed.
- Part B: the output of B11 for each project.
- Part C: "keys restricted".
- Part D: "markers set".
- Part E: green or red for each of the three runs.
- Assignment 3: "domains added", "demo invite created", then the result of trying the demo.
