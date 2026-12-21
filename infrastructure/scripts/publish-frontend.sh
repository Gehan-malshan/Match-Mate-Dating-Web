#!/usr/bin/env bash
set -euo pipefail
export AWS_REGION=ap-south-1 AWS_DEFAULT_REGION=ap-south-1 AWS_PAGER=
config=infrastructure/deployments/staging.json
website=$(jq -r '.websiteUrl' "$config")
bucket=$(jq -r '.websiteBucket' "$config")
account=$(aws sts get-caller-identity --query Account --output text)
[[ $bucket == "matchmate-staging-web-$account" ]]
[[ $website =~ ^https://[a-z0-9]+\.cloudfront\.net$ ]]
export VITE_GRAPHQL_API_URL="$website/graphql"
export VITE_REGISTRATION_ENABLED=false
export VITE_ONLINE_PAYMENTS_ENABLED=false
export VITE_EMAIL_DELIVERY_ENABLED=false
bun run build:web
# Retain previous hashed assets so a reverted index can still load its bundle.
aws s3 sync frontend/apps/web/dist/assets "s3://$bucket/assets/" --cache-control 'public,max-age=31536000,immutable' --no-progress
aws s3 sync frontend/apps/web/dist "s3://$bucket/" --exclude 'assets/*' --exclude 'index.html' --cache-control 'public,max-age=3600' --no-progress
aws s3 cp frontend/apps/web/dist/index.html "s3://$bucket/index.html" --content-type text/html --cache-control no-store --no-progress
printf 'Published frontend at %s\n' "$website"
