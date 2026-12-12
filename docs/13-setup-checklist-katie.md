# Assignment 1 for Katie: Custodian Account, Firebase Projects, GitHub

Time: about 45–60 minutes. Use a computer, not a phone.

**Never send me passwords, backup codes or recovery codes.** Everything I ask you to send at the end is safe to share; Firebase web configs are public by design.

---

## Part A: Custodian Google account (about 10 min)
1. Open a **new private/incognito browser window**, so the work stays separate from your personal and company accounts.
2. Go to **accounts.google.com/signup** and choose **For my personal use**.
3. Enter:
   - First name `SCE Platform`, last name `Build`
   - Your own birthday (you are creating this account as yourself)
   - Username: something neutral, such as `sce.platform.build` (add digits if it's taken)

   Don't use Esther's name, and don't use anything that suggests the account is Esther's.
4. Create a **strong, unique password** and save it in your password manager.
5. Recovery phone and email: use **your own personal** phone number. This is temporary; it changes at handoff. Don't use an Anderson Real Estate Group email.
6. Go to **myaccount.google.com/security**:
   1. Turn on **2-Step Verification**.
   2. Add a **passkey** (your computer or phone) or a **security key**.
   3. Under 2-Step Verification, open **Backup codes**, generate them, and store them offline (in your password manager or on paper).
7. Don't add any payment method anywhere, ever.

## Part B: Three Firebase projects (about 25 min)
Stay in the same private window, signed in as the custodian. Go to **console.firebase.google.com**.

Repeat these steps for each of the three projects:

| | Project name | Project ID to request | Web app nickname |
|---|---|---|---|
| 1 | `SCE Business` | `sce-business-<4 digits>` (e.g. `sce-business-2026`) | `admin` |
| 2 | `SCE Website` | `southern-crown-equestrian` (if taken: `southerncrown-equestrian`, then `sce-website-2026`) | `site` |
| 3 | `SCE Demo` | `sce-demo-<4 digits>` | `demo-admin` |

The website project ID becomes the temporary public address (`<id>.web.app`) and **can never be changed**, so it's worth getting a tidy one. A custom domain can be added later.

**B1. Create the project**
1. Click **Create a project**, then type the project name.
2. Under the name, click the project ID, edit it to the ID above, and continue.
3. Accept the Firebase terms. You're accepting them as yourself, the builder, which is correct.
4. **Google Analytics: turn OFF.**
5. If offered **Gemini in Firebase** or AI assistance: choose **No / Not now**.
6. Click **Create project** and wait.

The plan shown must be **Spark (no-cost)**. If any screen ever offers **Upgrade** or **Blaze**, or asks for a billing account, **stop** and tell me.

**B2. Authentication**
1. Go to **Build → Authentication → Get started → Sign-in method**.
2. Enable **Google**. Set the support email to the custodian Gmail, then Save.
3. Projects 1 and 3 only: also enable **Email/Password** (the first toggle only; leave "Email link" off).
4. Don't enable Anonymous, Phone, or anything else.

**B3. Firestore database**
1. Go to **Build → Firestore Database → Create database**.
2. If asked for an edition, choose **Standard**.
3. Database ID: leave it as `(default)`.
4. Location: **`us-east1` (South Carolina)**, the closest region to Georgia. **This choice is permanent.** Use the same location for all three projects.
5. Choose **Start in production mode** (deny all). I'll deploy the real security rules.
6. Click **Create**.

**B4. Register the web app**
1. Go to **Project Overview** (house icon) → **Add app** → **Web** (`</>`).
2. Nickname: from the table above. **Leave "Also set up Firebase Hosting" unchecked.**
3. Click **Register app**. The page shows a `firebaseConfig = { ... }` block. **Copy that block** into a text file, labeled with the project name.
4. Click **Continue to console**. Skip any "install the SDK" or CLI steps; I handle those.

Don't open **Storage**, **Functions** or **Extensions**. They would prompt for an upgrade.

## Part C: GitHub (about 10 min)
1. In the same private window, sign up at **github.com/signup** using the custodian Gmail.
   - Username: neutral, for example `sce-platform-build`.
   - Free plan.
2. Go to **Settings → Password and authentication** and turn on **two-factor authentication** (passkey or authenticator app). Save the recovery codes offline.
3. Click **+ → New repository**:
   - Name: `southern-crown-platform`
   - **Private**
   - No README, no .gitignore, no license
4. Give this Claude session access:
   1. Go to **claude.ai/connect-github** and connect the **custodian** GitHub account.
   2. Install the Claude GitHub App on **only** the `southern-crown-platform` repository.

   If claude.ai is signed in to your normal account, that's fine. The GitHub side is what must be the custodian account.

## Part D: Send me (in this chat)
1. The three **project IDs** you ended up with.
2. The three **firebaseConfig** blocks. These are public identifiers, not secrets.
3. The GitHub **username/repository** name.
4. Confirmation that all three projects show **Spark** and no billing account was requested.
5. Anything that didn't match these instructions. Screens change, so tell me what you saw.

## Coming later (not now)
- **Assignment 2 (deployment, about 15 min)**: run a short set of commands in Google Cloud Shell as the custodian. They set up keyless GitHub Actions deployment (Workload Identity Federation) with deploy-only permissions. I'll send exact commands once the first build is ready.
- **Assignment 3**: the website project's publisher allowlist entry (one console edit).
- **Mobile review**: optional Android Studio emulator setup, with instructions when we reach the first preview.


---
# Assignment 2 for Katie: secure the Firebase projects before any real data (about 30 min)

Status Dec 12: I verified, read-only, that all three projects exist, Firestore is live and currently **denies all access** (safe), Auth authorized domains are only `localhost`, `*.firebaseapp.com` and `*.web.app`, and **no Cloud Storage bucket exists** (good: Storage is not used). I also found that the **API keys are not yet restricted** (step 2).

## 1. Keyless deploy access (Cloud Shell, once per project)
Signed in as southerncrownplatform@gmail.com:
1. On GitHub, open `deploy/setup-wif.sh` on branch `claude/build` (after step 5, on `main`), click **Copy raw file**.
2. Open https://shell.cloud.google.com, run `nano setup-wif.sh`, paste, press Ctrl+O, Enter, Ctrl+X.
3. Run these one at a time:
```bash
bash setup-wif.sh sce-demo-2026
```
```bash
bash setup-wif.sh sce-platform
```
```bash
bash setup-wif.sh southern-crown-equestrian
```
What it does: creates a `deployer` service account with **deploy-only roles** (Firebase Rules Admin, Cloud Datastore Index Admin, Firebase Hosting Admin, Service Usage Consumer/Viewer, Firebase Viewer). It has no Owner/Editor rights, no access to data or users, and **no key is ever created**. Only this repository's `main` branch can use it. It enables only free APIs (IAM, IAM Credentials, STS, Firebase Rules). Nothing here enables billing.

## 2. Restrict the three API keys (Google Cloud console → APIs & Services → Credentials)
For each project's "Browser key (auto created by Firebase)":
- **Application restrictions → Websites:** `https://<project>.web.app/*`, `https://<project>.firebaseapp.com/*`, `http://localhost:5173/*`, `http://localhost/*`
- **API restrictions → Restrict key:** Identity Toolkit API, Token Service API, Cloud Firestore API. (Nothing else: no Analytics, no Storage.)
- Tell me when done; I will re-run the check that currently shows the keys are unrestricted.

## 3. Firestore marker documents (console → Firestore → Start collection)
These are deliberately set only by you, never by the app:
- In **sce-platform**: collection `settings`, document `environment`, field `kind` (string) = `production`
- In **sce-demo-2026**: collection `settings`, document `environment`, field `kind` = `demo`

## 4. Turn off Analytics
Project settings → Integrations → Google Analytics → unlink (sce-platform). The app never initializes it.

## 5. Merge the deploy workflow into main
On GitHub, the repository shows a "claude/build had recent pushes" banner: click **Compare & pull request**, then **Merge** (or tell me in chat that I may update `main` myself). The deploy button only appears once the workflow is on `main`. Then: GitHub → Actions → "Deploy Firestore rules" → Run workflow → `demo` first, then `business`, then `website`. I will confirm each deploy from the result.

## 6. Before real client or financial data (not now)
- Turn on 2-step verification for southerncrownplatform@gmail.com and your GitHub account.
- Owner invitation for Esther and the website publisher allowlist entry: I will give exact steps when the app shell is ready (P2).
