#!/usr/bin/env bash
set -euo pipefail
umask 077
export PATH="$PATH:/snap/bin"

export AWS_REGION=ap-south-1 AWS_DEFAULT_REGION=ap-south-1 AWS_PAGER=
sha=$(git rev-parse --short=12 HEAD)
[[ $sha =~ ^[0-9a-f]{12}$ && ${BUILD_NUMBER:-} =~ ^[0-9]+$ ]]
tag="sha-${sha}-ec2-b${BUILD_NUMBER}"

read -r account arn < <(aws sts get-caller-identity --query '[Account,Arn]' --output text)
if [[ ! $account =~ ^[0-9]{12}$ || $arn != "arn:aws:sts::$account:assumed-role/matchmate-staging-jenkins-controller-role/"* ]]; then
    echo 'Expected the staging Jenkins EC2 instance role.' >&2
    exit 1
fi

registry="$account.dkr.ecr.$AWS_REGION.amazonaws.com"
DOCKER_CONFIG=$(mktemp -d)
export DOCKER_CONFIG
trap 'docker logout "$registry" >/dev/null 2>&1 || true; rm -rf -- "$DOCKER_CONFIG"' EXIT
aws ecr get-login-password | docker login --username AWS --password-stdin "$registry"

services=(account-service event-service booking-service payment-service matchmaking-service
          notification-service moderation-service graphql-gateway workload-launcher)
for service in "${services[@]}"; do
    repository="matchmate/staging/$service"
    image="$registry/$repository:$tag"
    context="services/$service"
    if [[ $service == workload-launcher ]]; then
        context=infrastructure/kubernetes/workload-launcher
    fi
    docker buildx build --pull --platform linux/amd64 --provenance=false --sbom=false \
        --output type=docker -t "$image" "$context"
    [[ $(docker image inspect --format '{{.Os}}/{{.Architecture}}' "$image") == linux/amd64 ]]
    docker push "$image"
    read -r digest media_type < <(aws ecr describe-images --repository-name "$repository" \
        --image-ids "imageTag=$tag" --query 'imageDetails[0].[imageDigest,imageManifestMediaType]' --output text)
    [[ $digest =~ ^sha256:[0-9a-f]{64}$ ]]
    case "$media_type" in
        application/vnd.docker.distribution.manifest.v2+json|application/vnd.oci.image.manifest.v1+json) ;;
        *) echo "Unexpected manifest type for $image: $media_type" >&2; exit 1 ;;
    esac
    printf '%s\n' "$image" >> "$DOCKER_CONFIG/images"
    printf '%s@%s\n' "$registry/$repository" "$digest" >> "$DOCKER_CONFIG/digests"
done

cp "$DOCKER_CONFIG/images" ecr-images.txt
cp "$DOCKER_CONFIG/digests" ecr-digests.txt
