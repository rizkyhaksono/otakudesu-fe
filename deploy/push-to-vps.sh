#!/usr/bin/env bash
# Build otakudesu images locally, upload to VPS (no remote build), update Swarm services.
# Backend goes live before the frontend is built: the frontend build prerenders pages
# from the live API, so building it earlier would bake the old API's data into them.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
if [[ -f "${SCRIPT_DIR}/../../otakudesu-be/package.json" ]]; then
  ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
else
  ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
fi
ENV_FILE="${SCRIPT_DIR}/vps.env"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Missing $ENV_FILE — copy vps.env.example and set VPS_PASS." >&2
  exit 1
fi
# shellcheck source=/dev/null
source "$ENV_FILE"

: "${VPS_HOST:?}"
: "${VPS_USER:?}"
: "${VPS_PASS:?}"

RELEASE_TAG="${RELEASE_TAG:-$(git -C "$ROOT/otakudesu-fe" rev-parse --short HEAD)}"
BE_TAG="${BE_IMAGE_TAG:-otakudesu-be:${RELEASE_TAG}}"
FE_TAG="${FE_IMAGE_TAG:-otakudesu-fe:${RELEASE_TAG}}"
API_BUILD_URL="${API_BUILD_URL:-https://api.otakudesu.natee.my.id}"
SITE_URL="${NEXT_PUBLIC_SITE_URL:-https://otakudesu.natee.my.id}"
# Public: the id is in every page the site serves.
UMAMI_ID="${NEXT_PUBLIC_UMAMI_WEBSITE_ID:-2b12149b-80dc-4fba-8b8e-16fd76347056}"
ARCHIVE="/tmp/otakudesu-images-$$.tar.gz"

# SSH_ASKPASS hands ssh the password directly. sshpass types it into a fake terminal and
# sometimes lost it, and repeated failures get this IP banned; hence one shared login too.
SSH_OPTS=(-o StrictHostKeyChecking=accept-new -o NumberOfPasswordPrompts=1
  -o ControlMaster=auto -o ControlPersist=30m -o "ControlPath=/tmp/otakudesu-ssh-$$"
  -o ServerAliveInterval=30)
ASKPASS="$(mktemp)"
printf '#!/bin/sh\nprintf "%%s\\n" "$VPS_PASS"\n' > "$ASKPASS"
chmod 700 "$ASKPASS"
export VPS_PASS SSH_ASKPASS="$ASKPASS" SSH_ASKPASS_REQUIRE=force
trap 'ssh "${SSH_OPTS[@]}" -O exit "${VPS_USER}@${VPS_HOST}" 2>/dev/null || true; rm -f "$ASKPASS"' EXIT

ssh_cmd() {
  ssh "${SSH_OPTS[@]}" "${VPS_USER}@${VPS_HOST}" "$@"
}

# Upload one image, update its service and wait until the URL answers.
release() {
  local service="$1" image="$2" url="$3"

  echo "==> Saving ${image}..."
  docker save "$image" | gzip > "$ARCHIVE"

  echo "==> Uploading archive ($(du -h "$ARCHIVE" | cut -f1))..."
  scp "${SSH_OPTS[@]}" "$ARCHIVE" "${VPS_USER}@${VPS_HOST}:/tmp/otakudesu-images.tar.gz"
  rm -f "$ARCHIVE"

  echo "==> Updating ${service} -> ${image}..."
  ssh_cmd "SERVICE='${service}' IMAGE='${image}' URL='${url}' bash -s" <<'REMOTE'
set -euo pipefail
gunzip -c /tmp/otakudesu-images.tar.gz | docker load
rm -f /tmp/otakudesu-images.tar.gz

docker service update --image "$IMAGE" --detach=false "$SERVICE"
STATE="$(docker service inspect "$SERVICE" --format '{{.UpdateStatus.State}}' 2>/dev/null || true)"
[[ "$STATE" == "completed" || -z "$STATE" ]] || { echo "$SERVICE update state: $STATE" >&2; exit 1; }

for attempt in {1..12}; do
  curl -fsS --max-time 10 "$URL" >/dev/null && break
  [[ "$attempt" == 12 ]] && { echo "Health check failed: $URL" >&2; exit 1; }
  sleep 5
done
REMOTE
}

# Read before anything changes; also fails early when the VPS is unreachable.
OLD_IMAGES="$(ssh_cmd "docker service inspect otakudesu_be otakudesu_fe --format '{{.Spec.TaskTemplate.ContainerSpec.Image}}'" | tr '\n' ' ')"

# The API answers only callers with this token, and the frontend build reads the live API.
INTERNAL_API_TOKEN="$(ssh_cmd "docker service inspect otakudesu_fe --format '{{range .Spec.TaskTemplate.ContainerSpec.Env}}{{println .}}{{end}}'" | sed -n 's/^INTERNAL_API_TOKEN=//p')"
[[ -n "$INTERNAL_API_TOKEN" ]] || { echo "otakudesu_fe has no INTERNAL_API_TOKEN" >&2; exit 1; }
export INTERNAL_API_TOKEN

PLATFORM="${DOCKER_PLATFORM:-linux/amd64}"
echo "==> Building backend (${PLATFORM})..."
docker build --platform "${PLATFORM}" -t "${BE_TAG}" "${ROOT}/otakudesu-be"
release otakudesu_be "${BE_TAG}" "${API_BUILD_URL}/api/health"

# The build stage reads the live API, which Docker's cache cannot see, so never reuse it.
echo "==> Building frontend (${PLATFORM}, API_BASE_URL=$API_BUILD_URL)..."
docker build --platform "${PLATFORM}" --no-cache-filter builder \
  --secret "id=internal_api_token,env=INTERNAL_API_TOKEN" \
  --build-arg "API_BASE_URL=${API_BUILD_URL}" \
  --build-arg "NEXT_PUBLIC_SITE_URL=${SITE_URL}" \
  --build-arg "NEXT_PUBLIC_UMAMI_WEBSITE_ID=${UMAMI_ID}" \
  -t "${FE_TAG}" \
  "${ROOT}/otakudesu-fe"
release otakudesu_fe "${FE_TAG}" "${SITE_URL}/"

echo "==> Removing old images on VPS..."
ssh_cmd "for img in ${OLD_IMAGES}; do docker image rm \"\$img\" 2>/dev/null || true; done; docker service ls | grep otakudesu"

echo "==> Removing local images to free disk..."
docker rmi "${BE_TAG}" "${FE_TAG}" 2>/dev/null || true

echo "Done. Check ${SITE_URL}"
