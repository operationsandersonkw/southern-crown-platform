#!/usr/bin/env bash
# One-time, per Firebase project. Run in Google Cloud Shell while signed in as
# the project owner (southerncrownplatform@gmail.com). Creates:
#   - a deploy-only service account "deployer" (no keys are ever created)
#   - a Workload Identity pool that trusts ONLY GitHub repository
#     operationsandersonkw/southern-crown-platform, branch main
# Usage:  bash setup-wif.sh sce-demo-2026
#         bash setup-wif.sh sce-platform
#         bash setup-wif.sh southern-crown-equestrian
set -euo pipefail
PROJECT="${1:?project id}"
REPO="operationsandersonkw/southern-crown-platform"
case "$PROJECT" in sce-demo-2026|sce-platform|southern-crown-equestrian) ;; *) echo "Unknown project"; exit 1;; esac
gcloud config set project "$PROJECT" >/dev/null
NUM=$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')

# Free APIs needed for keyless sign-in. (No billing is enabled by this.)
gcloud services enable iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com firebaserules.googleapis.com

gcloud iam service-accounts describe "deployer@$PROJECT.iam.gserviceaccount.com" >/dev/null 2>&1 || \
  gcloud iam service-accounts create deployer --display-name="GitHub deploy (rules/hosting only)"
SA="deployer@$PROJECT.iam.gserviceaccount.com"

# Deploy-only roles. No Owner/Editor, no data access, no user/Auth admin.
for ROLE in roles/firebaserules.admin roles/datastore.indexAdmin roles/firebasehosting.admin \
            roles/serviceusage.serviceUsageConsumer roles/serviceusage.serviceUsageViewer roles/firebase.viewer; do
  gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$SA" --role="$ROLE" --condition=None >/dev/null
done

gcloud iam workload-identity-pools describe github --location=global >/dev/null 2>&1 || \
  gcloud iam workload-identity-pools create github --location=global --display-name="GitHub Actions"
gcloud iam workload-identity-pools providers describe github --location=global --workload-identity-pool=github >/dev/null 2>&1 || \
  gcloud iam workload-identity-pools providers create-oidc github --location=global --workload-identity-pool=github \
    --issuer-uri="https://token.actions.githubusercontent.com" \
    --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref" \
    --attribute-condition="assertion.repository=='$REPO' && assertion.ref=='refs/heads/main'"

gcloud iam service-accounts add-iam-policy-binding "$SA" --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/$NUM/locations/global/workloadIdentityPools/github/attribute.repository/$REPO" >/dev/null

# Safety check: there must be no user-managed keys on the deployer.
KEYS=$(gcloud iam service-accounts keys list --iam-account="$SA" --managed-by=user --format='value(name)')
[ -z "$KEYS" ] || { echo "WARNING: user-managed keys exist on $SA - delete them"; exit 1; }
echo "Done for $PROJECT (project number $NUM)."
