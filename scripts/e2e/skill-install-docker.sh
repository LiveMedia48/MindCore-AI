#!/usr/bin/env bash
# Bash 5.3+ can deadlock writing heredoc pipes on macOS before the reader starts.
if [[ ${OSTYPE:-} == darwin* && $BASH != /bin/bash ]] && ((BASH_VERSINFO[0] > 5 || (BASH_VERSINFO[0] == 5 && BASH_VERSINFO[1] >= 3))); then
  exec /bin/bash "$0" "$@"
fi
# Installs a prepared MindCore npm tarball in Docker and proves live ClawHub
# skill install works while uploaded archive installs stay disabled.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
source "$ROOT_DIR/scripts/lib/docker-e2e-image.sh"

IMAGE_NAME="$(docker_e2e_resolve_image "mindcore-skill-install-e2e" MINDCORE_SKILL_INSTALL_E2E_IMAGE)"
trap 'docker_e2e_cleanup_package_tgz "${PACKAGE_TGZ:-}"' EXIT

PACKAGE_TGZ="$(docker_e2e_prepare_package_tgz skill-install "${MINDCORE_CURRENT_PACKAGE_TGZ:-}")"
MINDCORE_TEST_STATE_SCRIPT_B64="$(docker_e2e_test_state_shell_b64 skill-install empty)"

docker_e2e_package_mount_args "$PACKAGE_TGZ"
docker_e2e_build_or_reuse "$IMAGE_NAME" skill-install "$ROOT_DIR/scripts/e2e/Dockerfile" "$ROOT_DIR" "bare"

echo "Running live ClawHub skill install Docker E2E..."
run_logged_print \
  skill-install-run \
  docker_e2e_run_with_harness \
  -e COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
  -e "MINDCORE_TEST_STATE_SCRIPT_B64=$MINDCORE_TEST_STATE_SCRIPT_B64" \
  -e "MINDCORE_SKILL_INSTALL_E2E_QUERY=${MINDCORE_SKILL_INSTALL_E2E_QUERY:-}" \
  -e "MINDCORE_SKILL_INSTALL_E2E_SLUG=${MINDCORE_SKILL_INSTALL_E2E_SLUG:-}" \
  -e "MINDCORE_SKILL_INSTALL_E2E_PREFERRED_SLUG=${MINDCORE_SKILL_INSTALL_E2E_PREFERRED_SLUG:-}" \
  "${DOCKER_E2E_PACKAGE_ARGS[@]}" \
  "$IMAGE_NAME" \
  bash scripts/e2e/lib/skills/clawhub-install-proof.sh
