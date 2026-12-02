#!/usr/bin/env bash
# Bash 5.3+ can deadlock writing heredoc pipes on macOS before the reader starts.
if [[ ${OSTYPE:-} == darwin* && $BASH != /bin/bash ]] && ((BASH_VERSINFO[0] > 5 || (BASH_VERSINFO[0] == 5 && BASH_VERSINFO[1] >= 3))); then
  exec /bin/bash "$0" "$@"
fi
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
source "$ROOT_DIR/scripts/lib/docker-e2e-image.sh"
source "$ROOT_DIR/scripts/e2e/lib/prepublish-plugin-registry.sh"

IMAGE_NAME="$(docker_e2e_resolve_image "mindcore-codex-media-path-e2e" MINDCORE_CODEX_MEDIA_PATH_E2E_IMAGE)"
PORT="$(docker_e2e_read_tcp_port_env MINDCORE_CODEX_MEDIA_PATH_PORT 18790)"
TIMEOUT_SECONDS="$(docker_e2e_read_positive_int_env MINDCORE_CODEX_MEDIA_PATH_TIMEOUT_SECONDS 180)"
LOG_TAIL_MAX_BYTES="$(docker_e2e_read_positive_int_env MINDCORE_CODEX_MEDIA_PATH_LOG_TAIL_MAX_BYTES 2097152)"
TOKEN="codex-media-path-e2e-$$"
MINDCORE_PREPUBLISH_PLUGIN_REGISTRY_DOCKER_ARGS=()
if [ -n "${MINDCORE_PREPUBLISH_PLUGIN_REGISTRY_DIR:-}" ]; then
  mindcore_prepublish_plugin_registry_configure_docker_args \
    "$MINDCORE_PREPUBLISH_PLUGIN_REGISTRY_DIR"
fi

docker_e2e_build_or_reuse "$IMAGE_NAME" codex-media-path "$ROOT_DIR/scripts/e2e/Dockerfile" "$ROOT_DIR"
MINDCORE_TEST_STATE_SCRIPT_B64="$(docker_e2e_test_state_shell_b64 codex-media-path empty)"

echo "Running Codex media-path Docker E2E..."
docker_e2e_run_logged_with_harness codex-media-path \
  -e COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
  -e MINDCORE_CODEX_MEDIA_PATH_PLUGIN_SPEC \
  -e "MINDCORE_CODEX_MEDIA_PATH_LOG_TAIL_MAX_BYTES=$LOG_TAIL_MAX_BYTES" \
  -e "MINDCORE_CODEX_MEDIA_PATH_TIMEOUT_SECONDS=$TIMEOUT_SECONDS" \
  -e "MINDCORE_ALLOW_INSECURE_PRIVATE_WS=1" \
  -e "MINDCORE_GATEWAY_TOKEN=$TOKEN" \
  -e "MINDCORE_TEST_STATE_SCRIPT_B64=$MINDCORE_TEST_STATE_SCRIPT_B64" \
  -e "PORT=$PORT" \
  ${MINDCORE_PREPUBLISH_PLUGIN_REGISTRY_DOCKER_ARGS[@]+"${MINDCORE_PREPUBLISH_PLUGIN_REGISTRY_DOCKER_ARGS[@]}"} \
  -v "$ROOT_DIR/src:/app/src:ro" \
  -v "$ROOT_DIR/test/helpers:/app/test/helpers:ro" \
  "$IMAGE_NAME" \
  bash scripts/e2e/lib/codex-media-path/scenario.sh
