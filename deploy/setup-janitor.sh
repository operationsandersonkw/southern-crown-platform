#!/usr/bin/env bash
# One-time, DEMO PROJECT ONLY (D52, D55). Run in Google Cloud Shell as the demo project owner.
# Creates "demo-janitor", a keyless service account that the daily "Demo cleanup" GitHub workflow
# uses to delete expired visitor demos and their throwaway sign-ins. It exists only in sce-demo-2026
# and has no access to the business or website projects. No keys are created; no billing is involved.
# The same steps are in docs/13 (Assignment 4) as a paste-in block that needs no copy of the repository.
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
echo "Done. No keys exist. Tell Claude; it will run a dry run of the cleanup from GitHub."
