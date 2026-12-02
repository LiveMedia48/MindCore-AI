#!/usr/bin/env bash
# Bash 5.3+ can deadlock writing heredoc pipes on macOS before the reader starts.
if [[ ${OSTYPE:-} == darwin* && $BASH != /bin/bash ]] && ((BASH_VERSINFO[0] > 5 || (BASH_VERSINFO[0] == 5 && BASH_VERSINFO[1] >= 3))); then
  exec /bin/bash "$0" "$@"
fi
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
source "$ROOT_DIR/scripts/lib/docker-e2e-image.sh"
source "$ROOT_DIR/scripts/e2e/lib/release-scenarios/docker.sh"

IMAGE_NAME="$(docker_e2e_resolve_image "mindcore-release-user-journey-e2e" MINDCORE_RELEASE_USER_JOURNEY_E2E_IMAGE)"
SKIP_BUILD="${MINDCORE_RELEASE_USER_JOURNEY_E2E_SKIP_BUILD:-0}"
HTTP_TIMEOUT_MS="$(
  docker_e2e_read_positive_int_env MINDCORE_RELEASE_USER_JOURNEY_HTTP_TIMEOUT_MS 5000
)"
HTTP_BODY_MAX_BYTES="$(
  docker_e2e_read_positive_int_env MINDCORE_RELEASE_USER_JOURNEY_HTTP_BODY_MAX_BYTES 1048576
)"
mindcore_release_prepare_docker release-user-journey
echo "Running release user journey Docker E2E..."
mindcore_release_run_docker \
  -e COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
  -e "MINDCORE_RELEASE_USER_JOURNEY_HTTP_TIMEOUT_MS=$HTTP_TIMEOUT_MS" \
  -e "MINDCORE_RELEASE_USER_JOURNEY_HTTP_BODY_MAX_BYTES=$HTTP_BODY_MAX_BYTES" \
  -e "MINDCORE_TEST_STATE_SCRIPT_B64=$MINDCORE_TEST_STATE_SCRIPT_B64" \
  "${DOCKER_E2E_PACKAGE_ARGS[@]}" \
  -i "$IMAGE_NAME" bash scripts/e2e/lib/release-user-journey/scenario.sh

echo "Release user journey Docker E2E passed."
