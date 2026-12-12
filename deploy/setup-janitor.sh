#!/usr/bin/env bash
# One-time, DEMO PROJECT ONLY (D52). Run in Google Cloud Shell as the demo project owner,
# after setup-wif.sh sce-demo-2026. Creates "demo-janitor", a keyless service account that the
# daily "Demo cleanup" workflow uses to delete visitor demos older than 7 days.
# It can touch only the DEMO project's data and sign-ins; it has no access to business or website.
set -euo pipefail
PROJECT=sce-demo-2026
REPO="operationsandersonkw/southern-crown-platform"
gcloud config set project "$PROJECT" >/dev/null
NUM=$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')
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
echo "Done. The daily Demo cleanup workflow will start using it automatically (GitHub → Actions → Demo cleanup → Run workflow to try a dry run now)."
