# Ownership and Handoff Plan (§04; D9 approved)

## Build period
1. **Katie** creates a neutral custodian Google account **as herself**, for example "SCE Platform Build".
   - MFA with a passkey or security key.
   - Recovery points to Katie temporarily.
   - It is never presented as Esther, uses none of Esther's personal information, and no terms are accepted for her.
2. The custodian creates `sce-business`, `sce-website` and `sce-demo` on **Spark**. No billing account is ever created. It also creates a **private** GitHub repository (owned by the custodian account or an organization).
3. No dependency on Katie's personal or Anderson Real Estate Group accounts or infrastructure.
4. Deploy credential: per D26. If Option A, it is a deploy-only service account kept as a build-environment secret.
5. Production holds no real client data until Esther enters it. The demo project holds fictional data only.

## Handoff (with Esther, on her own devices)
1. Esther signs in to the app with her own Google account (invitation pre-created). She becomes `owner`.
2. Katie invites Esther's account as **Owner** of all 3 Firebase projects. **Esther accepts the invitation and the terms herself.**
3. In the website project, Esther's UID is added to `publishers`, and the custodian's entry is removed.
4. Repository: transferred to a GitHub account Esther creates herself, or to a developer she chooses. Otherwise she receives a source archive.
5. The deploy service account (if any) is deleted and its keys revoked.
6. **Last:** the custodian is removed from the IAM of all projects, after Esther's ownership is confirmed. The custodian account is then deleted, or handed to Esther as a break-glass backup with its recovery details changed to hers.
7. Delivered to Esther:
   - brand files (including her original crest)
   - documentation
   - a fresh backup
   - a printed quick-start card
8. Each step is ticked off with a date in this file.
