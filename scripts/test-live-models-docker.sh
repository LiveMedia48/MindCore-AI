#!/usr/bin/env bash
# Bash 5.3+ can deadlock writing heredoc pipes on macOS before the reader starts.
if [[ ${OSTYPE:-} == darwin* && $BASH != /bin/bash ]] && ((BASH_VERSINFO[0] > 5 || (BASH_VERSINFO[0] == 5 && BASH_VERSINFO[1] >= 3))); then
  exec /bin/bash "$0" "$@"
fi
set -euo pipefail

SCRIPT_ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ROOT_DIR="${MINDCORE_LIVE_DOCKER_REPO_ROOT:-$SCRIPT_ROOT_DIR}"
ROOT_DIR="$(cd "$ROOT_DIR" && pwd)"
TRUSTED_HARNESS_DIR="${MINDCORE_LIVE_DOCKER_TRUSTED_HARNESS_DIR:-$SCRIPT_ROOT_DIR}"
if [[ -z "$TRUSTED_HARNESS_DIR" || ! -d "$TRUSTED_HARNESS_DIR" ]]; then
  echo "ERROR: trusted live Docker harness directory not found: ${TRUSTED_HARNESS_DIR:-<empty>}." >&2
  exit 1
fi
TRUSTED_HARNESS_DIR="$(cd "$TRUSTED_HARNESS_DIR" && pwd)"
source "$TRUSTED_HARNESS_DIR/scripts/lib/live-docker-auth.sh"
IMAGE_NAME="${MINDCORE_IMAGE:-mindcore:local}"
LIVE_IMAGE_NAME="${MINDCORE_LIVE_IMAGE:-${IMAGE_NAME}-live}"
PROFILE_FILE="$(mindcore_live_default_profile_file)"
DOCKER_AUTH_PRESTAGED=0
DOCKER_TRUSTED_HARNESS_CONTAINER_DIR="/trusted-harness"
DOCKER_TRUSTED_HARNESS_MOUNT=(-v "$TRUSTED_HARNESS_DIR":"$DOCKER_TRUSTED_HARNESS_CONTAINER_DIR":ro)

LIVE_MAX_MODELS="${MINDCORE_LIVE_MAX_MODELS:-}"
if [[ -n "$LIVE_MAX_MODELS" && ! "$LIVE_MAX_MODELS" =~ ^\+?[0-9]+$ ]]; then
  echo "invalid MINDCORE_LIVE_MAX_MODELS: $LIVE_MAX_MODELS" >&2
  exit 2
fi
LIVE_MODEL_TIMEOUT_MS="${MINDCORE_LIVE_MODEL_TIMEOUT_MS:-}"
if [[ -n "$LIVE_MODEL_TIMEOUT_MS" ]]; then
  LIVE_MODEL_TIMEOUT_MS="$(mindcore_live_read_positive_int_env MINDCORE_LIVE_MODEL_TIMEOUT_MS "$LIVE_MODEL_TIMEOUT_MS")"
fi
mindcore_live_init_temp_dirs

if mindcore_live_truthy "${MINDCORE_DOCKER_PROFILE_ENV_ONLY:-}"; then
  CONFIG_DIR="$(mktemp -d)"
  WORKSPACE_DIR="$(mktemp -d)"
  TEMP_DIRS+=("$CONFIG_DIR" "$WORKSPACE_DIR")
  MINDCORE_DOCKER_AUTH_DIRS=none
else
  CONFIG_DIR="${MINDCORE_CONFIG_DIR:-$HOME/.mindcore}"
  WORKSPACE_DIR="${MINDCORE_WORKSPACE_DIR:-$HOME/.mindcore/workspace}"
fi
mindcore_live_init_cache_home_dir
mindcore_live_init_managed_home
mindcore_live_init_profile_mount

mindcore_live_collect_auth_for_providers "${MINDCORE_LIVE_PROVIDERS:-},${MINDCORE_LIVE_GATEWAY_PROVIDERS:-}"
mindcore_live_finalize_auth_mounts

read -r -d '' LIVE_TEST_CMD <<'EOF' || true
set -euo pipefail
[ -f "$HOME/.profile" ] && [ -r "$HOME/.profile" ] && source "$HOME/.profile" || true
trusted_scripts_dir="${MINDCORE_LIVE_DOCKER_SCRIPTS_DIR:-/src/scripts}"
source "$trusted_scripts_dir/lib/live-docker-stage.sh"
mkdir -p "$XDG_CACHE_HOME" "$COREPACK_HOME" "$NPM_CONFIG_CACHE"
chmod 700 "$XDG_CACHE_HOME" "$COREPACK_HOME" "$NPM_CONFIG_CACHE" || true
tmp_dir="$(mktemp -d)"
mindcore_live_stage_mounted_auth
mindcore_live_stage_workspace "$tmp_dir"
cd "$tmp_dir"
mindcore_live_run_staged_script scripts/test-live -- src/agents/models.profiles.live.test.ts
EOF

MINDCORE_LIVE_DOCKER_REPO_ROOT="$ROOT_DIR" "$TRUSTED_HARNESS_DIR/scripts/test-live-build-docker.sh"
if mindcore_live_uses_managed_bind_dirs; then
  mindcore_live_chown_bind_dirs_for_container_user \
    "$LIVE_IMAGE_NAME" \
    "$DOCKER_USER" \
    "$CACHE_HOME_DIR" \
    "${DOCKER_HOME_DIR:-}"
fi

echo "==> Run live model tests (profile keys)"
echo "==> Target: src/agents/models.profiles.live.test.ts"
echo "==> Profile env only: ${MINDCORE_DOCKER_PROFILE_ENV_ONLY:-0}"
echo "==> Profile file: $PROFILE_STATUS"
echo "==> External auth dirs: ${AUTH_DIRS_CSV:-none}"
echo "==> External auth files: ${AUTH_FILES_CSV:-none}"
DOCKER_RUN_ARGS=()
mindcore_live_init_docker_run_args DOCKER_RUN_ARGS "${MINDCORE_LIVE_MODELS_DOCKER_RUN_TIMEOUT:-2100s}"
DOCKER_RUN_ARGS+=(--rm -t \
  -u "$DOCKER_USER" \
  --entrypoint bash \
  -e COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
  -e HOME=/home/node \
  -e NODE_OPTIONS="$(mindcore_live_container_node_options)" \
  -e MINDCORE_SKIP_CHANNELS=1 \
  -e MINDCORE_SUPPRESS_NOTES=1 \
  -e MINDCORE_DOCKER_AUTH_PRESTAGED="$DOCKER_AUTH_PRESTAGED" \
  -e MINDCORE_DOCKER_AUTH_DIRS_RESOLVED="$AUTH_DIRS_CSV" \
  -e MINDCORE_DOCKER_AUTH_FILES_RESOLVED="$AUTH_FILES_CSV" \
  -e MINDCORE_LIVE_DOCKER_SCRIPTS_DIR="${DOCKER_TRUSTED_HARNESS_CONTAINER_DIR}/scripts" \
  -e MINDCORE_LIVE_DOCKER_SOURCE_STAGE_MODE="${MINDCORE_LIVE_DOCKER_SOURCE_STAGE_MODE:-copy}" \
  -e MINDCORE_LIVE_TEST=1 \
  -e MINDCORE_LIVE_MODELS="${MINDCORE_LIVE_MODELS:-modern}" \
  -e MINDCORE_LIVE_PROVIDERS="${MINDCORE_LIVE_PROVIDERS:-}" \
  -e MINDCORE_LIVE_MAX_MODELS="$LIVE_MAX_MODELS" \
  -e MINDCORE_LIVE_MODEL_TIMEOUT_MS="$LIVE_MODEL_TIMEOUT_MS" \
  -e MINDCORE_LIVE_REQUIRE_PROFILE_KEYS="${MINDCORE_LIVE_REQUIRE_PROFILE_KEYS:-}" \
  -e MINDCORE_LIVE_GATEWAY_MODELS="${MINDCORE_LIVE_GATEWAY_MODELS:-}" \
  -e MINDCORE_LIVE_GATEWAY_PROVIDERS="${MINDCORE_LIVE_GATEWAY_PROVIDERS:-}" \
  -e MINDCORE_LIVE_GATEWAY_MAX_MODELS="${MINDCORE_LIVE_GATEWAY_MAX_MODELS:-}" \
  -e MINDCORE_VITEST_FS_MODULE_CACHE=0)
mindcore_live_append_array DOCKER_RUN_ARGS DOCKER_HOME_MOUNT
mindcore_live_append_array DOCKER_RUN_ARGS DOCKER_TRUSTED_HARNESS_MOUNT
DOCKER_RUN_ARGS+=(\
  -v "$CACHE_HOME_DIR":/home/node/.cache \
  -v "$ROOT_DIR":/src:ro \
  -v "$CONFIG_DIR":/home/node/.mindcore \
  -v "$WORKSPACE_DIR":/home/node/.mindcore/workspace)
mindcore_live_append_array DOCKER_RUN_ARGS EXTERNAL_AUTH_MOUNTS
mindcore_live_append_array DOCKER_RUN_ARGS PROFILE_MOUNT
DOCKER_RUN_ARGS+=(\
  "$LIVE_IMAGE_NAME" \
  -lc "$LIVE_TEST_CMD")
"${DOCKER_RUN_ARGS[@]}"
