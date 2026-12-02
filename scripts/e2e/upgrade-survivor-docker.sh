#!/usr/bin/env bash
# Bash 5.3+ can deadlock writing heredoc pipes on macOS before the reader starts.
if [[ ${OSTYPE:-} == darwin* && $BASH != /bin/bash ]] && ((BASH_VERSINFO[0] > 5 || (BASH_VERSINFO[0] == 5 && BASH_VERSINFO[1] >= 3))); then
  exec /bin/bash "$0" "$@"
fi
set -euo pipefail

PACKAGE_TGZ=""
AUTO_PREPUBLISH_PLUGIN_REGISTRY_ROOT=""
UPGRADE_SCENARIO_STAGE=""
WORKER_RUNTIME_HOST_ROOT=""
LIMITS_SUMMARY=""
run_completed="0"
diagnostics_ready=0
cleanup_outer() {
  local exit_status="$?"
  trap - EXIT
  set +e
  # Bash 3.2 can enter EXIT with status 0 after a fatal nounset expansion.
  # Only a successfully joined scenario may turn cleanup into a successful exit.
  if [ "$exit_status" -eq 0 ] && [ "$run_completed" != "1" ]; then
    echo "Upgrade survivor exited before the scenario completed." >&2
    exit_status=1
  fi
  if [ "$exit_status" -ne 0 ]; then
    if [ "$diagnostics_ready" = "1" ]; then
      publish_diagnostics ||
        echo "Upgrade survivor diagnostics missing; preserving original lane failure." >&2
    else
      echo "Upgrade survivor diagnostics missing: no private capture prepared." >&2
    fi
  fi
  if [ "$exit_status" -eq 0 ] && [ "${MINDCORE_UPGRADE_SURVIVOR_PUBLISHED_BASELINE:-0}" = "1" ] && [ "$diagnostics_ready" = "1" ]; then
    publish_diagnostics passed ||
      echo "Upgrade survivor diagnostics missing: successful receipt was not published." >&2
  fi
  if [ -n "$PACKAGE_TGZ" ]; then
    docker_e2e_cleanup_package_tgz "$PACKAGE_TGZ"
  fi
  if [ -n "$AUTO_PREPUBLISH_PLUGIN_REGISTRY_ROOT" ]; then
    rm -rf "$AUTO_PREPUBLISH_PLUGIN_REGISTRY_ROOT"
  fi
  if [ -n "$UPGRADE_SCENARIO_STAGE" ]; then
    rm -rf "$UPGRADE_SCENARIO_STAGE"
  fi
  if [ -n "$WORKER_RUNTIME_HOST_ROOT" ]; then
    if [ "$exit_status" -eq 0 ] && [ "$run_completed" = "1" ]; then
      # The image user owns the private child and can differ from the host user.
      if ! docker_e2e_docker_cmd run --rm --network none \
        --entrypoint rm \
        -v "$WORKER_RUNTIME_HOST_ROOT:/tmp/mindcore-worker-cleanup" \
        "$IMAGE_NAME" -rf -- /tmp/mindcore-worker-cleanup/runtime ||
        ! rm -rf "$WORKER_RUNTIME_HOST_ROOT"; then
        echo "Worker-cell runtime cleanup failed: $WORKER_RUNTIME_HOST_ROOT" >&2
        exit_status=1
      fi
    else
      echo "Preserved failed synthetic worker-cell state: $WORKER_RUNTIME_HOST_ROOT" >&2
    fi
  fi
  if [ "$exit_status" -ne 0 ]; then
    printf '[upgrade-survivor] FAILED (exit %s)\n' "$exit_status" >&2
  fi
  if [ -n "$LIMITS_SUMMARY" ]; then
    if [ -n "${GITHUB_STEP_SUMMARY:-}" ] && [ -s "$LIMITS_SUMMARY" ]; then
      cat "$LIMITS_SUMMARY" >> "$GITHUB_STEP_SUMMARY" || exit_status=1
    fi
    rm -f "$LIMITS_SUMMARY"
  fi
  exit "$exit_status"
}
trap cleanup_outer EXIT

HARNESS_ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ROOT_DIR="$(cd "${MINDCORE_DOCKER_E2E_REPO_ROOT:-$HARNESS_ROOT_DIR}" && pwd)"
DOCKER_E2E_HARNESS_ROOT_DIR="$HARNESS_ROOT_DIR"
source "$HARNESS_ROOT_DIR/scripts/lib/docker-e2e-image.sh"
source "$HARNESS_ROOT_DIR/scripts/lib/docker-e2e-package.sh"
source "$HARNESS_ROOT_DIR/scripts/lib/upgrade-survivor-diagnostics.sh"
source "$HARNESS_ROOT_DIR/scripts/lib/mindcore-e2e-instance.sh"
source "$HARNESS_ROOT_DIR/scripts/lib/frozen-target-compat.sh"
source "$HARNESS_ROOT_DIR/scripts/e2e/lib/prepublish-plugin-registry.sh"

UPGRADE_SCENARIO_ARGS=()
UPGRADE_COMPAT_ENV_ARGS=()
UPGRADE_SCENARIO_STAGE=""
UPGRADE_RUNNER="$HARNESS_ROOT_DIR/scripts/e2e/lib/upgrade-survivor/run.sh"
UPGRADE_SCENARIO_DIR=""
UPGRADE_TARGET_TRAIN=""
UPGRADE_TRUSTED_ASSERTIONS="scripts/e2e/lib/upgrade-survivor/assertions.mjs"
UPGRADE_TRUSTED_DIAGNOSTICS="/app/scripts/e2e/lib/upgrade-survivor/diagnostics.mjs"
context_status=0
mindcore_prepare_frozen_target_context "$ROOT_DIR" || context_status=$?
case "$context_status" in
  0)
    UPGRADE_TARGET_TRAIN="$(node --input-type=module - "$ROOT_DIR" "$MINDCORE_SELECTED_SHA" "$HARNESS_ROOT_DIR/scripts/lib/release-version.mjs" <<'NODE'
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
const [root, sha, classifier] = process.argv.slice(2);
const { parseReleaseVersion, classifyReleaseTrain } = await import(pathToFileURL(classifier).href);
const { version } = JSON.parse(execFileSync("git", ["-C", root, "show", `${sha}:package.json`], { encoding: "utf8" }));
const parsed = typeof version === "string" ? parseReleaseVersion(version) : null;
if (!parsed) throw new Error("Selected upgrade target has an invalid release version.");
const train = classifyReleaseTrain(parsed);
if (train === "unsupported-extended-stable-correction") {
  throw new Error("Selected extended-stable target has an unsupported correction version.");
}
process.stdout.write(train);
NODE
)"
    ;;
  1) ;;
  *) exit "$context_status" ;;
esac
mindcore_resolve_frozen_upgrade_survivor_capabilities "$ROOT_DIR"
mindcore_resolve_frozen_upgrade_skill_library_contract "$ROOT_DIR"
UPGRADE_COMPAT_ENV_ARGS+=(
  -e "MINDCORE_FROZEN_UPGRADE_SURVIVOR_SKILL_LIBRARY_MODE=$MINDCORE_FROZEN_UPGRADE_SURVIVOR_SKILL_LIBRARY_MODE"
  -e "MINDCORE_FROZEN_UPGRADE_SURVIVOR_TOOL_SEARCH_RECIPE=$MINDCORE_FROZEN_UPGRADE_SURVIVOR_TOOL_SEARCH_RECIPE"
  -e "MINDCORE_FROZEN_UPGRADE_SURVIVOR_MEMBERSHIP_MODE=$MINDCORE_FROZEN_UPGRADE_SURVIVOR_MEMBERSHIP_MODE"
)
if [ -n "${MINDCORE_UPGRADE_SURVIVOR_VOLUME_IDEMPOTENCE_BUDGET_SECONDS:-}" ]; then
  UPGRADE_COMPAT_ENV_ARGS+=(-e "MINDCORE_UPGRADE_SURVIVOR_VOLUME_IDEMPOTENCE_BUDGET_SECONDS=$MINDCORE_UPGRADE_SURVIVOR_VOLUME_IDEMPOTENCE_BUDGET_SECONDS")
fi
if [ "$UPGRADE_TARGET_TRAIN" = extended-stable ]; then
  if [ -n "${MINDCORE_UPGRADE_SURVIVOR_LIVE_MODELS:-}" ]; then
    echo "Selected extended-stable target does not support MINDCORE_UPGRADE_SURVIVOR_LIVE_MODELS with its frozen upgrade survivor runner." >&2
    exit 2
  elif [ "${MINDCORE_UPGRADE_SURVIVOR_LIVE_OPENAI:-0}" = "1" ]; then
    echo "Selected extended-stable target does not support MINDCORE_UPGRADE_SURVIVOR_LIVE_OPENAI with its frozen upgrade survivor runner." >&2
    exit 2
  fi
  # Extended-stable retains shipped state expectations. Regular releases keep
  # the trusted runner and its serving-turn/post-inference assertions together.
  UPGRADE_SCENARIO_DIR="$(mindcore_resolve_frozen_target_file \
    "$ROOT_DIR" scripts/e2e/lib/upgrade-survivor)"
  if [ -z "$UPGRADE_SCENARIO_DIR" ]; then
    echo "Selected extended-stable target does not provide an upgrade scenario." >&2
    exit 2
  fi
  UPGRADE_RUNNER="$UPGRADE_SCENARIO_DIR/run.sh"
  UPGRADE_TRUSTED_ASSERTIONS="/tmp/mindcore-release-harness/scripts/e2e/lib/upgrade-survivor/assertions.mjs"
  UPGRADE_TRUSTED_DIAGNOSTICS="/tmp/mindcore-release-harness/scripts/e2e/lib/upgrade-survivor/diagnostics.mjs"
  UPGRADE_NPM_PUBLISH_PLAN="$(mindcore_resolve_frozen_target_file \
    "$ROOT_DIR" scripts/lib/npm-publish-plan.mjs)"
  UPGRADE_WINDOWS_HELPERS="$(mindcore_resolve_frozen_target_file \
    "$ROOT_DIR" scripts/windows-cmd-helpers.mjs)"
  DOCKER_E2E_WINDOWS_HELPERS_PATH="$UPGRADE_WINDOWS_HELPERS"
  UPGRADE_BOUNDED_RESPONSE="$HARNESS_ROOT_DIR/scripts/lib/bounded-response.mjs"
  UPGRADE_DIAGNOSTICS="$HARNESS_ROOT_DIR/scripts/e2e/lib/upgrade-survivor/diagnostics.mjs"
  UPGRADE_NPM_REGISTRY_SERVER="$HARNESS_ROOT_DIR/scripts/e2e/lib/plugins/npm-registry-server.mjs"
  UPGRADE_PLUGIN_INDEX="$(mindcore_resolve_frozen_target_file \
    "$ROOT_DIR" scripts/e2e/lib/plugin-index-sqlite.mjs)"
  UPGRADE_ENV_LIMITS="$(mindcore_resolve_frozen_target_file \
    "$ROOT_DIR" scripts/e2e/lib/env-limits.mjs)"
  UPGRADE_TEXT_FILE_UTILS="$(mindcore_resolve_frozen_target_file \
    "$ROOT_DIR" scripts/e2e/lib/text-file-utils.mjs)"
  # Build the complete scenario tree before mounting it read-only. A nested
  # diagnostics bind cannot create its destination beneath a read-only mount.
  UPGRADE_SCENARIO_STAGE="$(mktemp -d "${TMPDIR:-/tmp}/mindcore-upgrade-scenario.XXXXXX")"
  cp -R "$UPGRADE_SCENARIO_DIR/." "$UPGRADE_SCENARIO_STAGE/"
  cp "$UPGRADE_DIAGNOSTICS" "$UPGRADE_SCENARIO_STAGE/diagnostics.mjs"
  cp "$HARNESS_ROOT_DIR/scripts/e2e/lib/upgrade-survivor/backup-rollback-summary.mjs" "$UPGRADE_SCENARIO_STAGE/backup-rollback-summary.mjs"
  cp "$HARNESS_ROOT_DIR/scripts/e2e/lib/upgrade-survivor/native-assignment-summary.mjs" "$UPGRADE_SCENARIO_STAGE/native-assignment-summary.mjs"
  cp "$HARNESS_ROOT_DIR/scripts/e2e/lib/upgrade-survivor/plugin-policy-summary.mjs" "$UPGRADE_SCENARIO_STAGE/plugin-policy-summary.mjs"
  cp "$HARNESS_ROOT_DIR/scripts/e2e/lib/upgrade-survivor/observations.mjs" "$UPGRADE_SCENARIO_STAGE/observations.mjs"
  cp "$HARNESS_ROOT_DIR/scripts/e2e/lib/upgrade-survivor/package-activation-recovery.mjs" "$UPGRADE_SCENARIO_STAGE/package-activation-recovery.mjs"
  chmod 0755 "$UPGRADE_SCENARIO_STAGE"
  UPGRADE_SCENARIO_ARGS+=(
    -v "$UPGRADE_SCENARIO_STAGE:/app/scripts/e2e/lib/upgrade-survivor:ro"
    -v "$UPGRADE_NPM_REGISTRY_SERVER:/app/scripts/e2e/lib/plugins/npm-registry-server.mjs:ro"
    -v "$UPGRADE_NPM_PUBLISH_PLAN:/app/scripts/lib/npm-publish-plan.mjs:ro"
    -v "$UPGRADE_BOUNDED_RESPONSE:/app/scripts/lib/bounded-response.mjs:ro"
    -v "$UPGRADE_PLUGIN_INDEX:/app/scripts/e2e/lib/plugin-index-sqlite.mjs:ro"
    -v "$UPGRADE_ENV_LIMITS:/app/scripts/e2e/lib/env-limits.mjs:ro"
    -v "$UPGRADE_TEXT_FILE_UTILS:/app/scripts/e2e/lib/text-file-utils.mjs:ro"
  )
fi

IMAGE_NAME="$(docker_e2e_resolve_image "mindcore-upgrade-survivor-e2e" MINDCORE_UPGRADE_SURVIVOR_E2E_IMAGE)"
SKIP_BUILD="${MINDCORE_UPGRADE_SURVIVOR_E2E_SKIP_BUILD:-0}"
DOCKER_RUN_TIMEOUT="${MINDCORE_UPGRADE_SURVIVOR_DOCKER_RUN_TIMEOUT:-1200s}"
COMMAND_TIMEOUT="${MINDCORE_UPGRADE_SURVIVOR_COMMAND_TIMEOUT:-900s}"
BASELINE_SPEC="${MINDCORE_UPGRADE_SURVIVOR_BASELINE_SPEC:-}"
SCENARIO="${MINDCORE_UPGRADE_SURVIVOR_SCENARIO:-base}"
SURVIVOR_RUNTIME_ROOT="${MINDCORE_UPGRADE_SURVIVOR_RUNTIME_ROOT:-/tmp/mindcore-upgrade-survivor-runtime}"
UPDATE_RESTART_MODE="${MINDCORE_UPGRADE_SURVIVOR_UPDATE_RESTART_MODE:-manual}"
if [ "$SCENARIO" = "git-release" ]; then
  export MINDCORE_UPGRADE_SURVIVOR_PUBLISHED_BASELINE=1
  # Each published package label selects its corresponding published Git tag.
  BASELINE_SPEC="${BASELINE_SPEC:-mindcore@2026.11.12}"
  # Every candidate update builds a release, and the kill points rerun their updates.
  DOCKER_RUN_TIMEOUT="${MINDCORE_UPGRADE_SURVIVOR_DOCKER_RUN_TIMEOUT:-14400s}"
  COMMAND_TIMEOUT="${MINDCORE_UPGRADE_SURVIVOR_COMMAND_TIMEOUT:-1800s}"
  # The outer `docker run` bound (3600s by default) must outlast the in-container one.
  export MINDCORE_DOCKER_E2E_RUN_TIMEOUT="${MINDCORE_DOCKER_E2E_RUN_TIMEOUT:-14700s}"
  # A serving Gateway shares the container with each full preflight build.
  export MINDCORE_DOCKER_E2E_MEMORY="${MINDCORE_DOCKER_E2E_MEMORY:-12g}"
elif [ "${MINDCORE_UPGRADE_SURVIVOR_PUBLISHED_BASELINE:-0}" = 1 ] &&
  { [ "$SCENARIO" = legacy-operator-state ] || [ "$SCENARIO" = plugin-deps-cleanup ]; }; then
  # Direct replays need the measured update-migration budgets too (#188684).
  DOCKER_RUN_TIMEOUT="${MINDCORE_UPGRADE_SURVIVOR_DOCKER_RUN_TIMEOUT:-2700s}"
  COMMAND_TIMEOUT="${MINDCORE_UPGRADE_SURVIVOR_COMMAND_TIMEOUT:-1500s}"
fi
if [ "$SCENARIO" = "abandoned-update" ] && [ -z "${MINDCORE_UPGRADE_SURVIVOR_UPDATE_RESTART_MODE:-}" ]; then
  UPDATE_RESTART_MODE="auto-auth"
fi
START_BUDGET_SECONDS="$(mindcore_e2e_read_positive_int_env MINDCORE_UPGRADE_SURVIVOR_START_BUDGET_SECONDS 300)"
STATUS_BUDGET_SECONDS="$(mindcore_e2e_read_positive_int_env MINDCORE_UPGRADE_SURVIVOR_STATUS_BUDGET_SECONDS 30)"
PROBE_TIMEOUT_MS="$(mindcore_e2e_read_nonnegative_int_env MINDCORE_UPGRADE_SURVIVOR_PROBE_TIMEOUT_MS 60000)"
PROBE_ATTEMPT_TIMEOUT_MS="$(
  mindcore_e2e_read_positive_int_env MINDCORE_UPGRADE_SURVIVOR_PROBE_ATTEMPT_TIMEOUT_MS 5000
)"
PROBE_MAX_BODY_BYTES="$(
  mindcore_e2e_read_positive_int_env MINDCORE_UPGRADE_SURVIVOR_PROBE_MAX_BODY_BYTES 1048576
)"
ROOT_MANAGED_VPS="${MINDCORE_UPGRADE_SURVIVOR_ROOT_MANAGED_VPS:-0}"
LIVE_MODEL_ROWS="$(node "$HARNESS_ROOT_DIR/scripts/e2e/lib/upgrade-survivor/live-models.mjs" rows)"
LIVE_ENABLED=0
LIVE_MODEL_ENV_ARGS=()
if [ -n "$LIVE_MODEL_ROWS" ]; then
  LIVE_ENABLED=1
  if [ "${MINDCORE_UPGRADE_SURVIVOR_PUBLISHED_BASELINE:-0}" != "1" ]; then
    echo "Live survivor turns require MINDCORE_UPGRADE_SURVIVOR_PUBLISHED_BASELINE=1" >&2
    exit 2
  fi
  LIVE_MODEL_TIMEOUT_SECONDS="$(
    mindcore_e2e_read_positive_int_env MINDCORE_UPGRADE_SURVIVOR_LIVE_OPENAI_TIMEOUT_SECONDS 180
  )"
  LIVE_MODEL_ENV_ARGS=(
    -e MINDCORE_UPGRADE_SURVIVOR_LIVE_MODELS="${MINDCORE_UPGRADE_SURVIVOR_LIVE_MODELS:-}"
    -e MINDCORE_UPGRADE_SURVIVOR_LIVE_OPENAI="${MINDCORE_UPGRADE_SURVIVOR_LIVE_OPENAI:-0}"
    -e MINDCORE_UPGRADE_SURVIVOR_LIVE_OPENAI_MODEL="${MINDCORE_UPGRADE_SURVIVOR_LIVE_OPENAI_MODEL:-openai/gpt-5.5}"
    -e MINDCORE_UPGRADE_SURVIVOR_LIVE_OPENAI_TIMEOUT_SECONDS="$LIVE_MODEL_TIMEOUT_SECONDS"
  )
  while IFS=$'\t' read -r live_model live_provider live_key_env live_artifact; do
    LIVE_MODEL_ENV_ARGS+=(-e "$live_key_env")
  done <<<"$LIVE_MODEL_ROWS"
fi

if { [ "$SCENARIO" = "sqlite-volume" ] || [ "$SCENARIO" = "recovery-cleanup" ] || [ "$SCENARIO" = "legacy-operator-state" ] || [ "$SCENARIO" = "cron-scheduled-authority" ]; } && [ "${MINDCORE_UPGRADE_SURVIVOR_PUBLISHED_BASELINE:-0}" != "1" ]; then
  echo "$SCENARIO requires MINDCORE_UPGRADE_SURVIVOR_PUBLISHED_BASELINE=1" >&2
  exit 1
fi
if [ "$SCENARIO" = "mobile-pairing-reconnect" ] && [ "${MINDCORE_UPGRADE_SURVIVOR_PUBLISHED_BASELINE:-0}" != "1" ]; then
  echo "mobile-pairing-reconnect requires MINDCORE_UPGRADE_SURVIVOR_PUBLISHED_BASELINE=1" >&2
  exit 1
fi
if [ "$SCENARIO" = "boot-plugin-convergence" ] && {
  [ "${MINDCORE_UPGRADE_SURVIVOR_PUBLISHED_BASELINE:-0}" != "1" ] ||
    [ "$UPDATE_RESTART_MODE" != "manual" ] ||
    [ "$ROOT_MANAGED_VPS" != "0" ] || [ "$LIVE_ENABLED" != "0" ];
}; then
  echo "boot-plugin-convergence requires a published baseline, isolated manual restart, and no live provider" >&2
  exit 2
fi
if [ "$SCENARIO" = "recovery-cleanup" ] && { [ "$UPDATE_RESTART_MODE" != "manual" ] || [ "$ROOT_MANAGED_VPS" != "0" ] || [ "$LIVE_ENABLED" != "0" ]; }; then
  echo "recovery-cleanup requires the isolated manual-restart fixture without live provider credentials" >&2
  exit 1
fi
if [ "$SCENARIO" = "mobile-pairing-reconnect" ] && { [ "$UPDATE_RESTART_MODE" != "manual" ] || [ "$ROOT_MANAGED_VPS" != "0" ] || [ "$LIVE_ENABLED" != "0" ]; }; then
  echo "mobile-pairing-reconnect requires the isolated manual-restart fixture without live provider credentials" >&2
  exit 1
fi

if [ "$SCENARIO" = "abandoned-update" ] && {
  [ "${MINDCORE_UPGRADE_SURVIVOR_PUBLISHED_BASELINE:-0}" != "1" ] ||
  [ "$UPDATE_RESTART_MODE" != "auto-auth" ] || [ "$ROOT_MANAGED_VPS" != "0" ] || [ "$LIVE_ENABLED" != "0" ];
}; then
  echo "abandoned-update requires the published baseline, auto-auth service fixture, and no live provider" >&2
  exit 1
fi

if [ "$SCENARIO" = "package-installed-recovery" ] && {
  [ "${MINDCORE_UPGRADE_SURVIVOR_PUBLISHED_BASELINE:-0}" != "0" ] ||
  [ -n "$BASELINE_SPEC" ] || [ "$UPDATE_RESTART_MODE" != "manual" ] ||
  [ "$ROOT_MANAGED_VPS" != "0" ] || [ "$LIVE_ENABLED" != "0" ];
}; then
  echo "package-installed-recovery requires an isolated current packed writer, manual restart, and no live provider" >&2
  exit 1
fi

if [ "$SCENARIO" = "projects-doctor" ] || [ "$SCENARIO" = "projects-startup-migration" ] || [ "$SCENARIO" = "cron-owner-doctor" ]; then
  worker_baseline_supported=0
  if [ "$BASELINE_SPEC" = "mindcore@2026.9.4" ] ||
    { [ "$SCENARIO" = "cron-owner-doctor" ] && [ "$BASELINE_SPEC" = "mindcore@2026.9.7" ]; }; then
    worker_baseline_supported=1
  fi
  if [ "${MINDCORE_UPGRADE_SURVIVOR_PUBLISHED_BASELINE:-0}" != "1" ] ||
    [ "$worker_baseline_supported" != "1" ] ||
    [ "$UPDATE_RESTART_MODE" != "manual" ] || [ "$ROOT_MANAGED_VPS" != "0" ] || [ "$LIVE_ENABLED" != "0" ]; then
    echo "$SCENARIO requires its audited published baseline, manual restart, isolated state, and no live provider" >&2
    exit 1
  fi
fi

if [ "$SCENARIO" = "workshop-doctor-recovery" ] && {
  [ "${MINDCORE_UPGRADE_SURVIVOR_PUBLISHED_BASELINE:-0}" != "1" ] ||
  [ "$UPDATE_RESTART_MODE" != "manual" ] || [ "$ROOT_MANAGED_VPS" != "0" ] || [ "$LIVE_ENABLED" != "0" ];
}; then
  echo "workshop-doctor-recovery requires the published baseline, manual restart, and no live provider" >&2
  exit 1
fi

if [ "$SCENARIO" = "dreaming-cron-doctor" ] && {
  [ "${MINDCORE_UPGRADE_SURVIVOR_PUBLISHED_BASELINE:-0}" != "1" ] ||
  [ "$BASELINE_SPEC" != "mindcore@2026.9.6" ] ||
  [ "$UPDATE_RESTART_MODE" != "manual" ] || [ "$ROOT_MANAGED_VPS" != "0" ] || [ "$LIVE_ENABLED" != "0" ];
}; then
  echo "dreaming-cron-doctor requires published mindcore@2026.9.6, manual restart, isolated state, and no live provider" >&2
  exit 1
fi

resolve_lane_artifact_suffix() {
  if [ -n "${MINDCORE_DOCKER_ALL_LANE_NAME:-}" ]; then
    printf "%s" "$MINDCORE_DOCKER_ALL_LANE_NAME"
    return
  fi

  if [ "$ROOT_MANAGED_VPS" = "1" ]; then
    printf "root-managed-vps-upgrade"
  elif [ "$UPDATE_RESTART_MODE" = "auto-auth" ]; then
    printf "update-restart-auth"
  elif [ "${MINDCORE_UPGRADE_SURVIVOR_PUBLISHED_BASELINE:-0}" = "1" ]; then
    printf "published-upgrade-survivor"
  else
    printf "upgrade-survivor"
  fi

  if [ -n "${BASELINE_SPEC// }" ]; then
    printf -- "-%s" "$BASELINE_SPEC"
  fi
  if [ "$SCENARIO" != "base" ]; then
    printf -- "-%s" "$SCENARIO"
  fi
}

LANE_ARTIFACT_SUFFIX="$(resolve_lane_artifact_suffix)"
LANE_ARTIFACT_SUFFIX="${LANE_ARTIFACT_SUFFIX//[^A-Za-z0-9_.-]/_}"
ARTIFACT_DIR="${MINDCORE_UPGRADE_SURVIVOR_ARTIFACT_DIR:-$ROOT_DIR/.artifacts/upgrade-survivor/$LANE_ARTIFACT_SUFFIX}"
UPGRADE_LIMITS_ARGS=()
prepare_limit_summary() {
  if [ "${GITHUB_ACTIONS:-}" != "true" ]; then
    return 0
  fi
  LIMITS_SUMMARY="$(mktemp "$ARTIFACT_DIR/limit-warnings.XXXXXX")"
  chmod 666 "$LIMITS_SUMMARY"
  UPGRADE_LIMITS_ARGS=(
    -e GITHUB_ACTIONS
    -e GITHUB_STEP_SUMMARY=/tmp/mindcore-limits-summary.md
    -v "$LIMITS_SUMMARY:/tmp/mindcore-limits-summary.md"
  )
}
DOCKER_RUN_USER_ARGS=()
UPGRADE_ENTRYPOINT=()
if [ "$UPDATE_RESTART_MODE" = auto-auth ] ||
  [ "$SCENARIO" = package-installed-recovery ]; then
  # MAC_OVERRIDE permits replacing unconfined; the entrypoint drops every capability.
  DOCKER_RUN_USER_ARGS+=(--user root --cgroupns private --cap-add SYS_ADMIN --cap-add MAC_OVERRIDE --security-opt apparmor=unconfined)
  UPGRADE_ENTRYPOINT=(bash /tmp/mindcore-release-harness/scripts/e2e/lib/upgrade-survivor/cgroup-entrypoint.sh)
fi
PROBE_ENV_ARGS=(
  -e MINDCORE_UPGRADE_SURVIVOR_PROBE_TIMEOUT_MS="$PROBE_TIMEOUT_MS"
  -e MINDCORE_UPGRADE_SURVIVOR_PROBE_ATTEMPT_TIMEOUT_MS="$PROBE_ATTEMPT_TIMEOUT_MS"
  -e MINDCORE_UPGRADE_SURVIVOR_PROBE_MAX_BODY_BYTES="$PROBE_MAX_BODY_BYTES"
)
if [ -n "${MINDCORE_UPGRADE_SURVIVOR_READYZ_ALLOW_FAILING:-}" ]; then
  PROBE_ENV_ARGS+=(
    -e MINDCORE_UPGRADE_SURVIVOR_READYZ_ALLOW_FAILING="$MINDCORE_UPGRADE_SURVIVOR_READYZ_ALLOW_FAILING"
  )
fi
if [ -n "${MINDCORE_UPGRADE_SURVIVOR_READYZ_ALLOW_DEGRADED:-}" ]; then
  PROBE_ENV_ARGS+=(
    -e MINDCORE_UPGRADE_SURVIVOR_READYZ_ALLOW_DEGRADED="$MINDCORE_UPGRADE_SURVIVOR_READYZ_ALLOW_DEGRADED"
  )
fi
if [ "$ROOT_MANAGED_VPS" = "1" ]; then
  if [ "${MINDCORE_UPGRADE_SURVIVOR_PUBLISHED_BASELINE:-0}" != "1" ]; then
    echo "MINDCORE_UPGRADE_SURVIVOR_ROOT_MANAGED_VPS=1 requires MINDCORE_UPGRADE_SURVIVOR_PUBLISHED_BASELINE=1" >&2
    exit 1
  fi
  DOCKER_RUN_USER_ARGS+=(--user root -e HOME=/root -e USER=root)
fi

normalize_npm_candidate() {
  local raw="$1"
  case "$raw" in
    mindcore@*)
      printf '%s\n' "$raw"
      ;;
    *@*)
      echo "MINDCORE_UPGRADE_SURVIVOR_CANDIDATE must be current, latest, beta, mindcore@<version>, a bare version, or a .tgz path." >&2
      return 1
      ;;
    *)
      printf 'mindcore@%s\n' "$raw"
      ;;
  esac
}

if [ "${MINDCORE_UPGRADE_SURVIVOR_PUBLISHED_BASELINE:-0}" = "1" ]; then
  if [ -z "${BASELINE_SPEC// }" ]; then
    echo "MINDCORE_UPGRADE_SURVIVOR_BASELINE_SPEC is required for published upgrade survivor" >&2
    exit 1
  fi

  mkdir -p "$ARTIFACT_DIR"
  if [ "$SCENARIO" = "projects-doctor" ] || [ "$SCENARIO" = "projects-startup-migration" ] || [ "$SCENARIO" = "cron-owner-doctor" ]; then
    ARTIFACT_DIR="$(mktemp -d "$ARTIFACT_DIR/worker-run.XXXXXX")"
    echo "Worker survivor artifacts: $ARTIFACT_DIR"
  fi
  chmod -R a+rwX "$ARTIFACT_DIR" || true
  prepare_diagnostics_capture
  prepare_limit_summary

  DOCKER_E2E_PACKAGE_ARGS=()
  CANDIDATE_RAW="${MINDCORE_UPGRADE_SURVIVOR_CANDIDATE:-current}"
  CANDIDATE_KIND="npm"
  CANDIDATE_IS_CURRENT=0
  CANDIDATE_SPEC=""

  if [ "$SCENARIO" = "git-release" ]; then
    if [ "$CANDIDATE_RAW" != current ] ||
      [ "$UPDATE_RESTART_MODE" != manual ] || [ "$LIVE_ENABLED" != 0 ]; then
      echo "git-release requires candidate current, manual restart, and no live models" >&2
      exit 2
    fi
    CANDIDATE_KIND="git"
    CANDIDATE_SPEC="$(git -C "$ROOT_DIR" rev-parse HEAD)"
    source_git="$(git -C "$ROOT_DIR" rev-parse --path-format=absolute --git-common-dir)"
    git_baseline_label="${MINDCORE_UPGRADE_SURVIVOR_GIT_BASELINE_SHA:-v${BASELINE_SPEC#mindcore@}}"
    git_baseline_ref="$git_baseline_label"
    [ "$git_baseline_ref" != main ] || git_baseline_ref=origin/main
    git_baseline_fetch_args=()
    git_baseline_fetch_refs=("$git_baseline_label")
    if [ "$(git -C "$ROOT_DIR" rev-parse --is-shallow-repository)" = true ]; then
      # The container's alternates do not inherit shallow boundaries, and its
      # merge-base needs both histories. Fetch ancestry but hydrate only tip blobs below.
      git_baseline_fetch_args+=(--unshallow)
      # Fetch remote boundary commits, not HEAD: the candidate may be unpublished.
      while IFS= read -r git_shallow_sha; do
        git_baseline_fetch_refs+=("$git_shallow_sha")
      done <"$source_git/shallow"
    fi
    if [ "${#git_baseline_fetch_args[@]}" -ne 0 ] ||
      ! baseline_sha="$(git -C "$ROOT_DIR" rev-parse --verify --quiet "$git_baseline_ref^{commit}")"; then
      # Request exact refs; an absent commit must use its full object ID.
      git -C "$ROOT_DIR" fetch --no-tags --filter=blob:none --recurse-submodules=no \
        "${git_baseline_fetch_args[@]}" origin "${git_baseline_fetch_refs[@]}"
      baseline_sha="$(git -C "$ROOT_DIR" rev-parse --verify 'FETCH_HEAD^{commit}')"
    fi
    # The container shares this repository's objects read-only. A partial clone lacks
    # blobs it never checked out, which the container cannot fetch; fetch them here.
    # Match DEV_UPDATE_CANDIDATE_LIMIT in src/infra/update-runner-git-replay.ts.
    git_preflight_max_commits=10
    git_hydration_commits="$(
      {
        printf '%s\n' "$baseline_sha" "$(git -C "$ROOT_DIR" merge-base "$baseline_sha" "$CANDIDATE_SPEC")"
        git -C "$ROOT_DIR" rev-list --max-count="$git_preflight_max_commits" "$CANDIDATE_SPEC"
      } | sort -u
    )"
    while IFS= read -r git_tree; do
      git_missing="$(git -C "$ROOT_DIR" ls-tree -r "$git_tree" | awk '$2 == "blob" { print $3 }' |
        GIT_NO_LAZY_FETCH=1 git -C "$ROOT_DIR" cat-file --batch-check | awk '$2 == "missing" { print $1 }')"
      if [ -n "$git_missing" ]; then
        # shellcheck disable=SC2086 # one object ID per word
        git -C "$ROOT_DIR" -c fetch.negotiationAlgorithm=noop fetch --no-tags --no-write-fetch-head \
          --recurse-submodules=no --filter=blob:none origin $git_missing
      fi
    done <<<"$git_hydration_commits"
    git_package_spec="${MINDCORE_UPGRADE_SURVIVOR_GIT_PACKAGE_SPEC:-mindcore@latest}"
    # `current` installs this checkout's packed package, so its own updater runs the switch.
    if [ "$git_package_spec" = current ]; then
      PACKAGE_TGZ="$(docker_e2e_prepare_package_tgz upgrade-survivor)"
      git_package_spec=/tmp/mindcore-current.tgz
    fi
    UPGRADE_SCENARIO_ARGS+=(
      -v "$source_git:/tmp/mindcore-source.git:ro"
      -e "MINDCORE_UPGRADE_SURVIVOR_GIT_BASELINE_SHA=$baseline_sha"
      -e "MINDCORE_UPGRADE_SURVIVOR_GIT_BASELINE_LABEL=$git_baseline_label"
      -e "MINDCORE_UPGRADE_SURVIVOR_GIT_ROUTE=${MINDCORE_UPGRADE_SURVIVOR_GIT_ROUTE:-baseline}"
      -e "MINDCORE_UPGRADE_SURVIVOR_GIT_KILL_POINTS=${MINDCORE_UPGRADE_SURVIVOR_GIT_KILL_POINTS:-stage build publish link-switch launcher-restore}"
      -e "MINDCORE_UPGRADE_SURVIVOR_GIT_PACKAGE_SPEC=$git_package_spec"
    )
  elif [ -n "${MINDCORE_CURRENT_PACKAGE_TGZ:-}" ] || [ "$CANDIDATE_RAW" = "current" ]; then
    PACKAGE_TGZ="$(docker_e2e_prepare_package_tgz upgrade-survivor)"
    CANDIDATE_KIND="tarball"
    CANDIDATE_IS_CURRENT=1
    CANDIDATE_SPEC="/tmp/mindcore-current.tgz"
  elif [[ "$CANDIDATE_RAW" == *.tgz ]]; then
    if [ ! -f "$CANDIDATE_RAW" ]; then
      echo "MindCore candidate tarball does not exist: $CANDIDATE_RAW" >&2
      exit 1
    fi
    PACKAGE_TGZ="$(docker_e2e_prepare_package_tgz upgrade-survivor "$CANDIDATE_RAW")"
    CANDIDATE_KIND="tarball"
    CANDIDATE_SPEC="/tmp/mindcore-current.tgz"
  else
    CANDIDATE_SPEC="$(normalize_npm_candidate "$CANDIDATE_RAW")"
  fi

  if { [ "$SCENARIO" = "projects-doctor" ] || [ "$SCENARIO" = "projects-startup-migration" ] || [ "$SCENARIO" = "cron-owner-doctor" ] || [ "$SCENARIO" = "dreaming-cron-doctor" ]; } && [ "$CANDIDATE_KIND" != "tarball" ]; then
    echo "$SCENARIO requires a frozen candidate tarball" >&2
    exit 1
  fi

  if [ "$CANDIDATE_IS_CURRENT" = "1" ] && [ -z "${MINDCORE_PREPUBLISH_PLUGIN_REGISTRY_DIR:-}" ]; then
    registry_required="$(
      MINDCORE_DOCKER_ALL_LANES=published-upgrade-survivor \
        MINDCORE_DOCKER_ALL_TIMINGS=0 \
        MINDCORE_UPGRADE_SURVIVOR_BASELINE_SPECS="$BASELINE_SPEC" \
        MINDCORE_UPGRADE_SURVIVOR_SCENARIOS="$SCENARIO" \
        node "$HARNESS_ROOT_DIR/scripts/test-docker-all.mjs" --plan-json | node -e '
          const plan = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
          const required = plan.needs?.prepublishPluginRegistry;
          if (typeof required !== "boolean") throw new Error("Docker planner omitted plugin registry requirements");
          process.stdout.write(required ? "1" : "0");
        '
    )"
    if [ "$registry_required" = "1" ]; then
      AUTO_PREPUBLISH_PLUGIN_REGISTRY_ROOT="$(
        mktemp -d "${TMPDIR:-/tmp}/mindcore-upgrade-survivor-plugin-registry.XXXXXX"
      )"
      MINDCORE_DOCKER_ALL_LANES=published-upgrade-survivor \
        MINDCORE_DOCKER_ALL_LOG_DIR="$AUTO_PREPUBLISH_PLUGIN_REGISTRY_ROOT" \
        MINDCORE_DOCKER_ALL_TIMINGS=0 \
        MINDCORE_UPGRADE_SURVIVOR_BASELINE_SPECS="$BASELINE_SPEC" \
        MINDCORE_UPGRADE_SURVIVOR_SCENARIOS="$SCENARIO" \
        node "$HARNESS_ROOT_DIR/scripts/test-docker-all.mjs" --prepare-plugin-registry
      export MINDCORE_PREPUBLISH_PLUGIN_REGISTRY_DIR="$AUTO_PREPUBLISH_PLUGIN_REGISTRY_ROOT/prepublish-plugin-registry"
    fi
  fi

  if [ -n "$PACKAGE_TGZ" ]; then
    docker_e2e_package_mount_args "$PACKAGE_TGZ"
  elif [ -n "${MINDCORE_PREPUBLISH_PLUGIN_REGISTRY_DIR:-}" ]; then
    mindcore_prepublish_plugin_registry_configure_docker_args "$MINDCORE_PREPUBLISH_PLUGIN_REGISTRY_DIR"
    DOCKER_E2E_PACKAGE_ARGS=("${MINDCORE_PREPUBLISH_PLUGIN_REGISTRY_DOCKER_ARGS[@]}")
  fi

  MINDCORE_TEST_STATE_FUNCTION_B64="$(docker_e2e_test_state_function_b64)"

  if [ "$SCENARIO" = "projects-startup-migration" ]; then
    if [ ! -f "${MINDCORE_UPGRADE_SURVIVOR_STARTUP_BINDINGS:-}" ]; then
      echo "projects-startup-migration requires reviewed candidate bindings via MINDCORE_UPGRADE_SURVIVOR_STARTUP_BINDINGS" >&2
      exit 1
    fi
    startup_bindings="$(cd "$(dirname "$MINDCORE_UPGRADE_SURVIVOR_STARTUP_BINDINGS")" && pwd)/$(basename "$MINDCORE_UPGRADE_SURVIVOR_STARTUP_BINDINGS")"
    UPGRADE_SCENARIO_ARGS+=(
      -v "$startup_bindings:/tmp/mindcore-project-startup-bindings.json:ro"
      -e MINDCORE_UPGRADE_SURVIVOR_STARTUP_BINDINGS=/tmp/mindcore-project-startup-bindings.json
    )
  fi

  if [ "$SCENARIO" = "projects-doctor" ] || [ "$SCENARIO" = "projects-startup-migration" ] || [ "$SCENARIO" = "cron-owner-doctor" ]; then
    WORKER_RUNTIME_HOST_ROOT="$(mktemp -d "$ARTIFACT_DIR/worker-runtime.XXXXXX")"
    chmod a+rwxt "$WORKER_RUNTIME_HOST_ROOT"
    UPGRADE_SCENARIO_ARGS+=(
      -v "$WORKER_RUNTIME_HOST_ROOT:$SURVIVOR_RUNTIME_ROOT"
    )
    # The container user creates/owns the private child, not the host mount point.
    SURVIVOR_RUNTIME_ROOT="$SURVIVOR_RUNTIME_ROOT/runtime"
  fi

  docker_e2e_build_or_reuse "$IMAGE_NAME" upgrade-survivor "$ROOT_DIR/scripts/e2e/Dockerfile" "$ROOT_DIR" "bare" "$SKIP_BUILD"
  if [ "$UPDATE_RESTART_MODE" = auto-auth ]; then
    # Have Docker load its default AppArmor profile before the setup process reattaches it.
    docker_e2e_docker_cmd run --rm --network none --entrypoint true "$IMAGE_NAME"
  fi

  echo "Running published upgrade survivor Docker E2E..."
  # Keep candidate images from selecting an older copy of the trusted release runner.
  docker_e2e_run_with_harness \
    --init \
    ${UPGRADE_LIMITS_ARGS[@]+"${UPGRADE_LIMITS_ARGS[@]}"} \
    -e COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    -e MINDCORE_TEST_STATE_FUNCTION_B64="$MINDCORE_TEST_STATE_FUNCTION_B64" \
    -e MINDCORE_UPGRADE_SURVIVOR_BASELINE="$BASELINE_SPEC" \
    -e MINDCORE_UPGRADE_SURVIVOR_PUBLISHED_BASELINE=1 \
    -e MINDCORE_UPGRADE_SURVIVOR_CANDIDATE_KIND="$CANDIDATE_KIND" \
    -e MINDCORE_UPGRADE_SURVIVOR_CANDIDATE_SPEC="$CANDIDATE_SPEC" \
    -e MINDCORE_DOCKER_E2E_SELECTED_SHA="${MINDCORE_DOCKER_E2E_SELECTED_SHA:-}" \
    -e MINDCORE_UPGRADE_SURVIVOR_SCENARIO="$SCENARIO" \
    -e MINDCORE_UPGRADE_SURVIVOR_RUNTIME_ROOT="$SURVIVOR_RUNTIME_ROOT" \
    -e MINDCORE_UPGRADE_SURVIVOR_UPDATE_RESTART_MODE="$UPDATE_RESTART_MODE" \
    -e MINDCORE_UPGRADE_SURVIVOR_COMMAND_TIMEOUT="$COMMAND_TIMEOUT" \
    -e MINDCORE_UPGRADE_SURVIVOR_VOLUME_SESSIONS="${MINDCORE_UPGRADE_SURVIVOR_VOLUME_SESSIONS:-}" \
    -e MINDCORE_UPGRADE_SURVIVOR_VOLUME_EVENTS_PER_SESSION="${MINDCORE_UPGRADE_SURVIVOR_VOLUME_EVENTS_PER_SESSION:-}" \
    -e MINDCORE_UPGRADE_SURVIVOR_VOLUME_CRON_JOBS="${MINDCORE_UPGRADE_SURVIVOR_VOLUME_CRON_JOBS:-}" \
    -e MINDCORE_UPGRADE_SURVIVOR_LEGACY_RUNTIME_DEPS_SYMLINK="${MINDCORE_UPGRADE_SURVIVOR_LEGACY_RUNTIME_DEPS_SYMLINK:-}" \
    -e MINDCORE_UPGRADE_SURVIVOR_ROOT_MANAGED_VPS="$ROOT_MANAGED_VPS" \
    -e MINDCORE_UPGRADE_SURVIVOR_TSX_IMPORT=/usr/local/lib/node_modules/tsx/dist/loader.mjs \
    -e MINDCORE_UPGRADE_SURVIVOR_SUMMARY_JSON=/tmp/mindcore-upgrade-survivor-artifacts/summary.json \
    -e MINDCORE_UPGRADE_SURVIVOR_START_BUDGET_SECONDS="$START_BUDGET_SECONDS" \
    -e MINDCORE_UPGRADE_SURVIVOR_STATUS_BUDGET_SECONDS="$STATUS_BUDGET_SECONDS" \
    -e MINDCORE_UPGRADE_SURVIVOR_CLAWHUB_FIXTURE_SERVER=/tmp/mindcore-clawhub-fixture-server.cjs \
    -e MINDCORE_UPGRADE_SURVIVOR_CONFIG_PARKING_HELPER=/tmp/mindcore-config-parking.mjs \
    -e MINDCORE_PREPUBLISH_PLUGIN_REGISTRY_SERVER_SCRIPT=/tmp/mindcore-release-harness/scripts/e2e/lib/plugins/npm-registry-server.mjs \
    ${UPGRADE_COMPAT_ENV_ARGS[@]+"${UPGRADE_COMPAT_ENV_ARGS[@]}"} \
    "${PROBE_ENV_ARGS[@]}" \
    ${LIVE_MODEL_ENV_ARGS[@]+"${LIVE_MODEL_ENV_ARGS[@]}"} \
    -v "$ARTIFACT_DIR:/tmp/mindcore-upgrade-survivor-artifacts" \
    -v "$HARNESS_ROOT_DIR/scripts/e2e/lib/clawhub-fixture-server.cjs:/tmp/mindcore-clawhub-fixture-server.cjs:ro" \
    -v "$HARNESS_ROOT_DIR/scripts/e2e/lib/upgrade-survivor/config-parking.mjs:/tmp/mindcore-config-parking.mjs:ro" \
    -v "$HARNESS_ROOT_DIR/scripts:/tmp/mindcore-release-harness/scripts:ro" \
    -v "$UPGRADE_RUNNER:/tmp/mindcore-upgrade-survivor-run.sh:ro" \
    ${UPGRADE_SCENARIO_ARGS[@]+"${UPGRADE_SCENARIO_ARGS[@]}"} \
    ${DOCKER_E2E_PACKAGE_ARGS[@]+"${DOCKER_E2E_PACKAGE_ARGS[@]}"} \
    ${DOCKER_RUN_USER_ARGS[@]+"${DOCKER_RUN_USER_ARGS[@]}"} \
    "$IMAGE_NAME" \
    ${UPGRADE_ENTRYPOINT[@]+"${UPGRADE_ENTRYPOINT[@]}"} \
    timeout --kill-after=30s "$DOCKER_RUN_TIMEOUT" bash /tmp/mindcore-upgrade-survivor-run.sh
  run_completed="1"
  exit 0
fi

PACKAGE_TGZ="$(docker_e2e_prepare_package_tgz upgrade-survivor "${MINDCORE_CURRENT_PACKAGE_TGZ:-}")"
if [ "$SCENARIO" = "release-update" ]; then
  docker_e2e_package_mount_args "$PACKAGE_TGZ"
  mkdir -p "$ARTIFACT_DIR"
  chmod a+rwx "$ARTIFACT_DIR"
  UPGRADE_SCENARIO_STAGE="$(mktemp -d "${TMPDIR:-/tmp}/mindcore-release-fixtures.XXXXXX")"
  if [ "${MINDCORE_UPGRADE_SURVIVOR_RELEASE_CASE:-}" != downgrade ]; then
    node "$HARNESS_ROOT_DIR/scripts/e2e/lib/upgrade-survivor/release-fixture.mjs" \
      "$ROOT_DIR" "$PACKAGE_TGZ" "$UPGRADE_SCENARIO_STAGE"
  fi
  MINDCORE_UPGRADE_SURVIVOR_BULK_RECEIPT="$ARTIFACT_DIR/migration-bulk-access.json" \
    node "$HARNESS_ROOT_DIR/scripts/e2e/lib/upgrade-survivor/schema-downgrade-source.mjs" \
    "$ROOT_DIR" "$PACKAGE_TGZ" "$UPGRADE_SCENARIO_STAGE" "${MINDCORE_SCHEMA_DOWNGRADE_BASE_SHA:-}"
  docker_e2e_build_or_reuse "$IMAGE_NAME" upgrade-survivor "$ROOT_DIR/scripts/e2e/Dockerfile" "$ROOT_DIR" "bare" "$SKIP_BUILD"
  case "${MINDCORE_UPGRADE_SURVIVOR_RELEASE_CASE:-}" in
    "") release_cases=(healthy crash) ;;
    healthy|crash|downgrade) release_cases=("$MINDCORE_UPGRADE_SURVIVOR_RELEASE_CASE") ;;
    *) echo "Unknown release survivor case" >&2; exit 1 ;;
  esac
  downgrade_selected="$(node -p "require(process.argv[1]).selected" "$UPGRADE_SCENARIO_STAGE/downgrade-source.json")"
  if [ -z "${MINDCORE_UPGRADE_SURVIVOR_RELEASE_CASE:-}" ] && [ "$downgrade_selected" = true ]; then
    release_cases+=(downgrade)
  fi
  for release_case in "${release_cases[@]}"; do
    mkdir -p "$ARTIFACT_DIR/$release_case"
    release_runner=release-update.mjs
    if [ "$release_case" = downgrade ]; then
      [ "$downgrade_selected" = true ] || { echo "Downgrade requires a schema/migration change and pinned fork." >&2; exit 1; }
      release_runner=schema-downgrade-run.mjs
    fi
    docker_e2e_run_with_harness \
      --init \
      --user root \
      -e MINDCORE_UPGRADE_SURVIVOR_RELEASE_CASE="$release_case" \
      -e MINDCORE_UPGRADE_SURVIVOR_ARTIFACT_ROOT=/tmp/mindcore-upgrade-survivor-artifacts \
      -v "$ARTIFACT_DIR/$release_case:/tmp/mindcore-upgrade-survivor-artifacts" \
      -v "$UPGRADE_SCENARIO_STAGE:/tmp/mindcore-release-fixtures:ro" \
      "${DOCKER_E2E_PACKAGE_ARGS[@]}" \
      "$IMAGE_NAME" \
      timeout --kill-after=30s "$DOCKER_RUN_TIMEOUT" \
      node "scripts/e2e/lib/upgrade-survivor/$release_runner"
  done
  run_completed="1"
  exit 0
fi
if [ "$SCENARIO" != "package-installed-recovery" ] && [ -z "${MINDCORE_PREPUBLISH_PLUGIN_REGISTRY_DIR:-}" ]; then
  AUTO_PREPUBLISH_PLUGIN_REGISTRY_ROOT="$(
    mktemp -d "${TMPDIR:-/tmp}/mindcore-upgrade-survivor-plugin-registry.XXXXXX"
  )"
  planner_lane="upgrade-survivor"
  if [ "$UPDATE_RESTART_MODE" = "auto-auth" ]; then
    planner_lane="update-restart-auth"
  fi
  MINDCORE_DOCKER_ALL_LANES="$planner_lane" \
    MINDCORE_DOCKER_ALL_LOG_DIR="$AUTO_PREPUBLISH_PLUGIN_REGISTRY_ROOT" \
    MINDCORE_DOCKER_ALL_TIMINGS=0 \
    MINDCORE_UPGRADE_SURVIVOR_SCENARIOS="$SCENARIO" \
    node "$HARNESS_ROOT_DIR/scripts/test-docker-all.mjs" --prepare-plugin-registry
  export MINDCORE_PREPUBLISH_PLUGIN_REGISTRY_DIR="$AUTO_PREPUBLISH_PLUGIN_REGISTRY_ROOT/prepublish-plugin-registry"
fi
docker_e2e_package_mount_args "$PACKAGE_TGZ"
MINDCORE_TEST_STATE_FUNCTION_B64="$(docker_e2e_test_state_function_b64)"
mkdir -p "$ARTIFACT_DIR"
chmod -R a+rwX "$ARTIFACT_DIR" || true
prepare_diagnostics_capture
prepare_limit_summary

docker_e2e_build_or_reuse "$IMAGE_NAME" upgrade-survivor "$ROOT_DIR/scripts/e2e/Dockerfile" "$ROOT_DIR" "bare" "$SKIP_BUILD"
if [ "$SCENARIO" = "package-installed-recovery" ]; then
  docker_e2e_run_with_harness \
    --init \
    ${UPGRADE_LIMITS_ARGS[@]+"${UPGRADE_LIMITS_ARGS[@]}"} \
    -e COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    -e MINDCORE_TEST_STATE_FUNCTION_B64="$MINDCORE_TEST_STATE_FUNCTION_B64" \
    -e MINDCORE_UPGRADE_SURVIVOR_ARTIFACT_ROOT=/tmp/mindcore-upgrade-survivor-artifacts \
    -e MINDCORE_UPGRADE_SURVIVOR_INSTALLED_RECOVERY_CUT="${MINDCORE_UPGRADE_SURVIVOR_INSTALLED_RECOVERY_CUT:-}" \
    -e MINDCORE_DOCKER_E2E_SELECTED_SHA="${MINDCORE_DOCKER_E2E_SELECTED_SHA:-}" \
    -v "$ARTIFACT_DIR:/tmp/mindcore-upgrade-survivor-artifacts" \
    -v "$HARNESS_ROOT_DIR/scripts:/tmp/mindcore-release-harness/scripts:ro" \
    ${DOCKER_E2E_PACKAGE_ARGS[@]+"${DOCKER_E2E_PACKAGE_ARGS[@]}"} \
    -e MINDCORE_E2E_COMMAND_TIMEOUT="$COMMAND_TIMEOUT" \
    ${DOCKER_RUN_USER_ARGS[@]+"${DOCKER_RUN_USER_ARGS[@]}"} \
    "$IMAGE_NAME" \
    ${UPGRADE_ENTRYPOINT[@]+"${UPGRADE_ENTRYPOINT[@]}"} \
    timeout --kill-after=30s "$DOCKER_RUN_TIMEOUT" \
    bash /tmp/mindcore-release-harness/scripts/e2e/lib/upgrade-survivor/installed-recovery.sh
  run_completed="1"
  exit 0
fi
if [ "$UPDATE_RESTART_MODE" = auto-auth ]; then
  docker_e2e_docker_cmd run --rm --network none --entrypoint true "$IMAGE_NAME"
fi

echo "Running upgrade survivor Docker E2E..."
docker_e2e_run_with_harness \
  --init \
  ${UPGRADE_LIMITS_ARGS[@]+"${UPGRADE_LIMITS_ARGS[@]}"} \
  -e COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
  -e MINDCORE_TEST_STATE_FUNCTION_B64="$MINDCORE_TEST_STATE_FUNCTION_B64" \
  -e MINDCORE_UPGRADE_SURVIVOR_ARTIFACT_ROOT=/tmp/mindcore-upgrade-survivor-artifacts \
  -e MINDCORE_UPGRADE_SURVIVOR_ROOT_MANAGED_VPS="$ROOT_MANAGED_VPS" \
  -e MINDCORE_UPGRADE_SURVIVOR_SCENARIO="$SCENARIO" \
  -e MINDCORE_UPGRADE_SURVIVOR_UPDATE_RESTART_MODE="$UPDATE_RESTART_MODE" \
  -e MINDCORE_UPGRADE_SURVIVOR_COMMAND_TIMEOUT="$COMMAND_TIMEOUT" \
  -e MINDCORE_UPGRADE_SURVIVOR_START_BUDGET_SECONDS="$START_BUDGET_SECONDS" \
  -e MINDCORE_UPGRADE_SURVIVOR_STATUS_BUDGET_SECONDS="$STATUS_BUDGET_SECONDS" \
  -e MINDCORE_UPGRADE_SURVIVOR_CLAWHUB_FIXTURE_SERVER=/tmp/mindcore-clawhub-fixture-server.cjs \
  -e MINDCORE_UPGRADE_SURVIVOR_CONFIG_PARKING_HELPER=/tmp/mindcore-config-parking.mjs \
  -e MINDCORE_UPGRADE_SURVIVOR_TRUSTED_ASSERTIONS="$UPGRADE_TRUSTED_ASSERTIONS" \
  -e MINDCORE_UPGRADE_SURVIVOR_TRUSTED_DIAGNOSTICS="$UPGRADE_TRUSTED_DIAGNOSTICS" \
  -e MINDCORE_PREPUBLISH_PLUGIN_REGISTRY_SERVER_SCRIPT=/tmp/mindcore-release-harness/scripts/e2e/lib/plugins/npm-registry-server.mjs \
  ${UPGRADE_COMPAT_ENV_ARGS[@]+"${UPGRADE_COMPAT_ENV_ARGS[@]}"} \
  "${PROBE_ENV_ARGS[@]}" \
  -v "$ARTIFACT_DIR:/tmp/mindcore-upgrade-survivor-artifacts" \
  -v "$HARNESS_ROOT_DIR/scripts/e2e/lib/clawhub-fixture-server.cjs:/tmp/mindcore-clawhub-fixture-server.cjs:ro" \
  -v "$HARNESS_ROOT_DIR/scripts/e2e/lib/upgrade-survivor/config-parking.mjs:/tmp/mindcore-config-parking.mjs:ro" \
  -v "$HARNESS_ROOT_DIR/scripts:/tmp/mindcore-release-harness/scripts:ro" \
  ${UPGRADE_SCENARIO_ARGS[@]+"${UPGRADE_SCENARIO_ARGS[@]}"} \
  ${DOCKER_E2E_PACKAGE_ARGS[@]+"${DOCKER_E2E_PACKAGE_ARGS[@]}"} \
  ${DOCKER_RUN_USER_ARGS[@]+"${DOCKER_RUN_USER_ARGS[@]}"} \
  "$IMAGE_NAME" \
  ${UPGRADE_ENTRYPOINT[@]+"${UPGRADE_ENTRYPOINT[@]}"} \
 timeout --kill-after=30s "$DOCKER_RUN_TIMEOUT" bash -lc 'set -euo pipefail
 source scripts/lib/mindcore-e2e-instance.sh
 source scripts/e2e/lib/prepublish-plugin-registry.sh

export npm_config_loglevel=error
export npm_config_fund=false
export npm_config_audit=false
export MINDCORE_UPGRADE_SURVIVOR_ARTIFACT_ROOT="${MINDCORE_UPGRADE_SURVIVOR_ARTIFACT_ROOT:-/tmp/mindcore-upgrade-survivor-artifacts}"
export MINDCORE_UPGRADE_SURVIVOR_RUNTIME_ROOT="${MINDCORE_UPGRADE_SURVIVOR_RUNTIME_ROOT:-/tmp/mindcore-upgrade-survivor-runtime}"
TRUSTED_ASSERTIONS="${MINDCORE_UPGRADE_SURVIVOR_TRUSTED_ASSERTIONS:-scripts/e2e/lib/upgrade-survivor/assertions.mjs}"
TRUSTED_DIAGNOSTICS="${MINDCORE_UPGRADE_SURVIVOR_TRUSTED_DIAGNOSTICS:-$PWD/scripts/e2e/lib/upgrade-survivor/diagnostics.mjs}"
mkdir -p "$MINDCORE_UPGRADE_SURVIVOR_ARTIFACT_ROOT"
export TMPDIR="${MINDCORE_UPGRADE_SURVIVOR_TMPDIR:-$MINDCORE_UPGRADE_SURVIVOR_RUNTIME_ROOT/tmp}"
export MINDCORE_TEST_STATE_TMPDIR="${MINDCORE_UPGRADE_SURVIVOR_TEST_STATE_TMPDIR:-$MINDCORE_UPGRADE_SURVIVOR_RUNTIME_ROOT/state-tmp}"
export npm_config_prefix="$MINDCORE_UPGRADE_SURVIVOR_ARTIFACT_ROOT/npm-prefix"
export NPM_CONFIG_PREFIX="$npm_config_prefix"
export npm_config_cache="${MINDCORE_UPGRADE_SURVIVOR_NPM_CACHE:-$MINDCORE_UPGRADE_SURVIVOR_RUNTIME_ROOT/npm-cache}"
export NPM_CONFIG_CACHE="$npm_config_cache"
export npm_config_tmp="$TMPDIR"
mkdir -p "$MINDCORE_UPGRADE_SURVIVOR_RUNTIME_ROOT" "$TMPDIR" "$MINDCORE_TEST_STATE_TMPDIR" "$npm_config_prefix" "$npm_config_cache"
chmod 700 "$npm_config_cache" || true
export PATH="$npm_config_prefix/bin:$PATH"
export CI=true
export MINDCORE_NO_ONBOARD=1
export MINDCORE_NO_PROMPT=1
export MINDCORE_SKIP_PROVIDERS=1
export MINDCORE_SKIP_CHANNELS=1
export MINDCORE_DISABLE_BONJOUR=1
export GATEWAY_AUTH_TOKEN_REF="upgrade-survivor-token"
export OPENAI_API_KEY="sk-mindcore-upgrade-survivor"
export DISCORD_BOT_TOKEN="upgrade-survivor-discord-token"
export TELEGRAM_BOT_TOKEN="123456:upgrade-survivor-telegram-token"
SCENARIO="${MINDCORE_UPGRADE_SURVIVOR_SCENARIO:-base}"
if [ "$SCENARIO" = "feishu-channel" ]; then
  export FEISHU_APP_SECRET="upgrade-survivor-feishu-secret"
fi
if [ "$SCENARIO" = "configured-plugin-installs" ] || [ "$SCENARIO" = "sqlite-volume" ]; then
  export BRAVE_API_KEY="BSA_upgrade_survivor_brave_key"
fi

UPDATE_RESTART_MODE="${MINDCORE_UPGRADE_SURVIVOR_UPDATE_RESTART_MODE:-manual}"
command_timeout="${MINDCORE_UPGRADE_SURVIVOR_COMMAND_TIMEOUT:-900s}"
PORT=18789
START_BUDGET="$(mindcore_e2e_read_positive_int_env MINDCORE_UPGRADE_SURVIVOR_START_BUDGET_SECONDS 300)"
STATUS_BUDGET="$(mindcore_e2e_read_positive_int_env MINDCORE_UPGRADE_SURVIVOR_STATUS_BUDGET_SECONDS 30)"
GATEWAY_LOG="$MINDCORE_UPGRADE_SURVIVOR_ARTIFACT_ROOT/gateway.log"
SYSTEMCTL_SHIM_LOG="$MINDCORE_UPGRADE_SURVIVOR_ARTIFACT_ROOT/systemctl-shim.log"
SYSTEMCTL_SHIM_PID_FILE="$MINDCORE_UPGRADE_SURVIVOR_ARTIFACT_ROOT/systemctl-shim.pid"
SYSTEMCTL_SHIM_DAEMON_LOG="$MINDCORE_UPGRADE_SURVIVOR_ARTIFACT_ROOT/systemctl-shim-gateway.log"
BASELINE_SERVICE_INSTALL_JSON="$MINDCORE_UPGRADE_SURVIVOR_ARTIFACT_ROOT/baseline-service-install.json"
BASELINE_SERVICE_INSTALL_ERR="$MINDCORE_UPGRADE_SURVIVOR_ARTIFACT_ROOT/baseline-service-install.err"
export MINDCORE_UPGRADE_SURVIVOR_SYSTEMCTL_SHIM_LOG="$SYSTEMCTL_SHIM_LOG"
export MINDCORE_UPGRADE_SURVIVOR_SYSTEMCTL_SHIM_PID_FILE="$SYSTEMCTL_SHIM_PID_FILE"
export MINDCORE_UPGRADE_SURVIVOR_SYSTEMCTL_SHIM_DAEMON_LOG="$SYSTEMCTL_SHIM_DAEMON_LOG"
export MINDCORE_UPGRADE_SURVIVOR_BASELINE_SERVICE_INSTALL_JSON="$BASELINE_SERVICE_INSTALL_JSON"
export MINDCORE_UPGRADE_SURVIVOR_BASELINE_SERVICE_INSTALL_ERR="$BASELINE_SERVICE_INSTALL_ERR"

gateway_pid=""
plugin_registry_pid=""
clawhub_fixture_pid=""
run_completed="0"
cleanup() {
  if [ -s "$SYSTEMCTL_SHIM_PID_FILE" ]; then
    systemctl --user stop mindcore-gateway.service >/dev/null 2>&1 || true
  fi
  mindcore_e2e_terminate_gateways "${gateway_pid:-}"
  if [ -s "$SYSTEMCTL_SHIM_PID_FILE" ]; then
    mindcore_e2e_terminate_gateways "$(cat "$SYSTEMCTL_SHIM_PID_FILE" 2>/dev/null || true)"
  fi
  mindcore_e2e_stop_process "${plugin_registry_pid:-}"
  mindcore_e2e_stop_process "${clawhub_fixture_pid:-}"
}
CURRENT_PHASE="setup"
on_exit() {
  local result="$1"
  trap - EXIT
  set +e
  if [ "$result" -eq 0 ] && [ "$run_completed" != "1" ]; then
    echo "Upgrade survivor exited before all assertions completed." >&2
    result=1
  fi
  if [ "$result" -ne 0 ]; then
    node "$TRUSTED_DIAGNOSTICS" capture \
      "$MINDCORE_UPGRADE_SURVIVOR_ARTIFACT_ROOT" "$CURRENT_PHASE" "$result" ||
      echo "Upgrade survivor diagnostics missing; preserving original phase failure." >&2
  fi
  cleanup
  exit "$result"
}
trap '"'"'on_exit $?'"'"' EXIT

wait_for_fixture_port() {
  local pid="$1" port_file="$2" log_file="$3" label="$4"
  for _ in $(seq 1 100); do
    [ -s "$port_file" ] && return 0
    mindcore_e2e_process_alive "$pid" || break
    sleep 0.1
  done
  mindcore_e2e_print_log "$log_file" >&2
  echo "Timed out waiting for upgrade survivor $label." >&2
  return 1
}

configure_clawhub_fixture() {
  unset MINDCORE_CLAWHUB_URL CLAWHUB_URL
  [ -z "${MINDCORE_PREPUBLISH_PLUGIN_REGISTRY_DIR:-}" ] && return 0
  local fixture_root="$MINDCORE_UPGRADE_SURVIVOR_ARTIFACT_ROOT/clawhub-fixture" port_file log_file
  port_file="$fixture_root/port"
  log_file="$fixture_root/server.log"
  mkdir -p "$fixture_root"
  node "$MINDCORE_UPGRADE_SURVIVOR_CLAWHUB_FIXTURE_SERVER" \
    prepublish-artifacts "$port_file" \
    "$MINDCORE_PREPUBLISH_PLUGIN_REGISTRY_DIR/prepublish-plugin-registry.json" >"$log_file" 2>&1 &
  clawhub_fixture_pid="$!"
  wait_for_fixture_port "$clawhub_fixture_pid" "$port_file" "$log_file" "ClawHub fixture"
  export MINDCORE_CLAWHUB_URL="http://127.0.0.1:$(cat "$port_file")"
}

 configure_plugin_registry() {
   local fixture_root="$MINDCORE_UPGRADE_SURVIVOR_ARTIFACT_ROOT/plugin-registry"
   local package_dir="$fixture_root/package"
   local tarball="$fixture_root/mindcore-brave-plugin-2026.5.2.tgz"
   local registry_args=()

   if [ "${MINDCORE_UPGRADE_SURVIVOR_SCENARIO:-base}" = "configured-plugin-installs" ]; then
    mkdir -p "$package_dir"
    FIXTURE_PACKAGE_DIR="$package_dir" FIXTURE_PACKAGE_VERSION="2026.5.2" \
      node /tmp/mindcore-release-harness/scripts/e2e/lib/fixture.mjs brave-plugin
    tar -czf "$tarball" -C "$fixture_root" package
    registry_args+=("@openclaw/brave-plugin" "2026.5.2" "$tarball")
  fi

   if [ "${#registry_args[@]}" -eq 0 ]; then
     [ -n "${MINDCORE_PREPUBLISH_PLUGIN_REGISTRY_DIR:-}" ] || return 0
   fi

 mindcore_prepublish_plugin_registry_start \
     "${MINDCORE_PREPUBLISH_PLUGIN_REGISTRY_DIR:-}" \
     "${MINDCORE_DOCKER_E2E_SELECTED_SHA:-}" \
     "$package_version" \
     "${MINDCORE_PREPUBLISH_PLUGIN_REGISTRY_MANIFEST_SHA256:-}" \
     "$fixture_root" \
     plugin_registry_pid \
     ${registry_args[@]+"${registry_args[@]}"}
 }

install_companion_plugins() {
  local authored_config="$MINDCORE_UPGRADE_SURVIVOR_ARTIFACT_ROOT/companion-install-authored.json"
  local trusted_assertions="${MINDCORE_UPGRADE_SURVIVOR_TRUSTED_ASSERTIONS:-scripts/e2e/lib/upgrade-survivor/assertions.mjs}"
  local install_status=0
  local restore_status=0
  node "$MINDCORE_UPGRADE_SURVIVOR_CONFIG_PARKING_HELPER" \
    park-companion-install "$MINDCORE_CONFIG_PATH" "$authored_config"

  set +e
  mindcore_e2e_fixture_plugin_command mindcore -- \
    plugins install "npm:@openclaw/discord@$package_version" --pin
  install_status=$?
  if [ "$install_status" -eq 0 ]; then
    mindcore_e2e_fixture_plugin_command mindcore -- \
      plugins install "clawhub:@openclaw/whatsapp@$package_version"
    install_status=$?
  fi
  if [ "$install_status" -eq 0 ]; then
    node "$MINDCORE_UPGRADE_SURVIVOR_CLAWHUB_FIXTURE_SERVER" \
      assert-prepublish-requests "$MINDCORE_CLAWHUB_URL" "@openclaw/whatsapp" "$package_version"
    install_status=$?
  fi
  if [ "$install_status" -eq 0 ]; then
    mindcore_e2e_fixture_plugin_command mindcore -- \
      plugins install "npm:@openclaw/codex@$package_version" --pin
    install_status=$?
  fi
  if [ "$install_status" -eq 0 ]; then
    # Inspection validates config too; keep the legacy migration specimen parked
    # until companion installation and its provenance checks have both finished.
    node "$trusted_assertions" \
      assert-companion-installs "$package_version" \
      "${MINDCORE_E2E_LAST_FIXTURE_PLUGIN_CAPABILITY_CONSENT_SUPPORTED:?missing candidate capability-consent support}"
    install_status=$?
  fi
  node "$MINDCORE_UPGRADE_SURVIVOR_CONFIG_PARKING_HELPER" \
    restore "$MINDCORE_CONFIG_PATH" "$authored_config"
  restore_status=$?
  set -e

  if [ "$install_status" -ne 0 ]; then
    return "$install_status"
  fi
  if [ "$restore_status" -ne 0 ]; then
    return "$restore_status"
  fi
}

mindcore_e2e_eval_test_state_from_b64 "${MINDCORE_TEST_STATE_FUNCTION_B64:?missing MINDCORE_TEST_STATE_FUNCTION_B64}"
if [ "$UPDATE_RESTART_MODE" = "auto-auth" ]; then
  account_home="$(getent passwd "$(id -u)" | cut -d: -f6)"
  if [ -z "$account_home" ]; then
    echo "Could not resolve the current account home" >&2
    exit 1
  fi
  mindcore_test_state_create "$account_home" upgrade-survivor
  export HOME="$account_home"
  export USERPROFILE="$account_home"
  export MINDCORE_STATE_DIR="$account_home/.mindcore"
  export MINDCORE_CONFIG_PATH="$MINDCORE_STATE_DIR/mindcore.json"
  unset MINDCORE_HOME
else
  mindcore_test_state_create upgrade-survivor upgrade-survivor
fi
node scripts/e2e/lib/upgrade-survivor/assertions.mjs seed

CURRENT_PHASE="install-candidate"
mindcore_e2e_install_package "$MINDCORE_UPGRADE_SURVIVOR_ARTIFACT_ROOT/install.log" "upgrade survivor package" "$npm_config_prefix"
command -v mindcore >/dev/null
package_version="$(node -p "JSON.parse(require(\"node:fs\").readFileSync(process.argv[1] + \"/lib/node_modules/mindcore/package.json\", \"utf8\")).version" "$npm_config_prefix")"

echo "Checking dirty-state config before update..."
CURRENT_PHASE="prepare-state"
MINDCORE_UPGRADE_SURVIVOR_ASSERT_STAGE=baseline node scripts/e2e/lib/upgrade-survivor/assertions.mjs assert-config
MINDCORE_UPGRADE_SURVIVOR_ASSERT_STAGE=baseline node scripts/e2e/lib/upgrade-survivor/assertions.mjs assert-state
configure_clawhub_fixture
configure_plugin_registry
install_companion_plugins
if [ "$UPDATE_RESTART_MODE" = "auto-auth" ]; then
  # shellcheck disable=SC1091
  source scripts/e2e/lib/upgrade-survivor/update-restart-auth.sh
  prepare_update_restart_probe_current_install "$PORT" "$GATEWAY_LOG"
  pre_update_service_pid="$(cat "$SYSTEMCTL_SHIM_PID_FILE")"
  pre_update_systemctl_lines="$(wc -l <"$SYSTEMCTL_SHIM_LOG")"
else
  # This inline lane installs the candidate first and seeds deliberately retired
  # config. Repair it before update: the installed preflight refuses invalid
  # config, rather than starting a release trial to migrate it.
  echo "Running non-interactive doctor repair for dirty-state config..."
  CURRENT_PHASE="doctor"
  if ! mindcore_e2e_maybe_timeout "$command_timeout" mindcore doctor --fix --non-interactive >"$MINDCORE_UPGRADE_SURVIVOR_ARTIFACT_ROOT/doctor.log" 2>&1; then
    echo "mindcore doctor failed" >&2
    mindcore_e2e_print_log "$MINDCORE_UPGRADE_SURVIVOR_ARTIFACT_ROOT/doctor.log" >&2
    exit 1
  fi
  if ! mindcore_e2e_maybe_timeout "$command_timeout" mindcore config validate >>"$MINDCORE_UPGRADE_SURVIVOR_ARTIFACT_ROOT/doctor.log" 2>&1; then
    echo "post-doctor config validation failed" >&2
    mindcore_e2e_print_log "$MINDCORE_UPGRADE_SURVIVOR_ARTIFACT_ROOT/doctor.log" >&2
    exit 1
  fi
fi

echo "Running package update against the mounted tarball..."
TRUSTED_DIAGNOSTICS="${MINDCORE_UPGRADE_SURVIVOR_TRUSTED_DIAGNOSTICS:-$PWD/scripts/e2e/lib/upgrade-survivor/diagnostics.mjs}"
CURRENT_PHASE="update-candidate"
update_args=(update --tag "${MINDCORE_CURRENT_PACKAGE_TGZ:?missing MINDCORE_CURRENT_PACKAGE_TGZ}" --yes --json)
if [ "$UPDATE_RESTART_MODE" != "auto-auth" ]; then
  update_args+=(--no-restart)
fi
set +e
mindcore_e2e_maybe_timeout "$command_timeout" env -u MINDCORE_GATEWAY_TOKEN -u MINDCORE_GATEWAY_PASSWORD MINDCORE_ALLOW_ROOT=1 NODE_OPTIONS="${NODE_OPTIONS:+$NODE_OPTIONS }--import=$TRUSTED_DIAGNOSTICS" mindcore "${update_args[@]}" >"$MINDCORE_UPGRADE_SURVIVOR_ARTIFACT_ROOT/update.json" 2>"$MINDCORE_UPGRADE_SURVIVOR_ARTIFACT_ROOT/update.err"
update_status=$?
set -e
if [ "$update_status" -ne 0 ]; then
  echo "mindcore update failed" >&2
  validate_status=0
  mindcore_e2e_maybe_timeout "$command_timeout" mindcore config validate --json >"$MINDCORE_UPGRADE_SURVIVOR_ARTIFACT_ROOT/post-update-validate.json" 2>"$MINDCORE_UPGRADE_SURVIVOR_ARTIFACT_ROOT/post-update-validate.err" || validate_status=$?
  echo "post-update config validation probe status=$validate_status" >&2
  mindcore_e2e_print_log "$MINDCORE_UPGRADE_SURVIVOR_ARTIFACT_ROOT/post-update-validate.err" >&2 || true
  mindcore_e2e_print_log "$MINDCORE_UPGRADE_SURVIVOR_ARTIFACT_ROOT/post-update-validate.json" >&2 || true
  mindcore_e2e_print_log "$MINDCORE_UPGRADE_SURVIVOR_ARTIFACT_ROOT/update.err" >&2 || true
  mindcore_e2e_print_log "$MINDCORE_UPGRADE_SURVIVOR_ARTIFACT_ROOT/update.json" >&2 || true
  exit "$update_status"
fi
if [ "$UPDATE_RESTART_MODE" = "auto-auth" ]; then
  echo "Skipping doctor repair until after restart proof."
fi

echo "Verifying config and state survived update..."
CURRENT_PHASE="assert-state"
node scripts/e2e/lib/upgrade-survivor/assertions.mjs assert-config
node scripts/e2e/lib/upgrade-survivor/assertions.mjs assert-state

startup_summary="n/a"
if [ "$UPDATE_RESTART_MODE" = "auto-auth" ]; then
  assert_update_restart_service_replaced "$pre_update_service_pid" "$pre_update_systemctl_lines"
  echo "Gateway restart was handled by mindcore update."
else
  echo "Starting gateway from upgraded state..."
  CURRENT_PHASE="start-gateway"
  start_epoch="$(node -e "process.stdout.write(String(Date.now()))")"
  mindcore gateway --port "$PORT" --bind loopback --allow-unconfigured >"$GATEWAY_LOG" 2>&1 &
  gateway_pid="$!"
  mindcore_e2e_wait_gateway_ready "$gateway_pid" "$GATEWAY_LOG" "$((10#$START_BUDGET * 4))" "$PORT"
  ready_epoch="$(node -e "process.stdout.write(String(Date.now()))")"
  start_seconds=$(((ready_epoch - start_epoch + 999) / 1000))
  if [ "$start_seconds" -gt "$START_BUDGET" ]; then
    if ! node scripts/lib/check-limits.mts scripts/e2e/upgrade-survivor-docker.sh "Upgrade startup budget" "gateway startup exceeded survivor budget: ${start_seconds}s > ${START_BUDGET}s"; then
      mindcore_e2e_print_log "$GATEWAY_LOG" >&2
      exit 1
    fi
  fi
  startup_summary="${start_seconds}s"
fi

echo "Checking gateway HTTP probes..."
CURRENT_PHASE="http-probes"
node scripts/e2e/lib/upgrade-survivor/probe-gateway.mjs \
  --base-url "http://127.0.0.1:$PORT" \
  --path /healthz \
  --expect live \
  --out "$MINDCORE_UPGRADE_SURVIVOR_ARTIFACT_ROOT/healthz.json"

readyz_probe_args=(
  --base-url "http://127.0.0.1:$PORT"
  --path /readyz
  --expect ready
)
if [ -n "${MINDCORE_UPGRADE_SURVIVOR_READYZ_ALLOW_FAILING:-}" ]; then
  readyz_probe_args+=(--allow-failing "$MINDCORE_UPGRADE_SURVIVOR_READYZ_ALLOW_FAILING")
fi
if [ "${MINDCORE_UPGRADE_SURVIVOR_READYZ_ALLOW_DEGRADED:-}" = "1" ]; then
  readyz_probe_args+=(--allow-degraded-ready)
fi
readyz_probe_args+=(--out "$MINDCORE_UPGRADE_SURVIVOR_ARTIFACT_ROOT/readyz.json")
node scripts/e2e/lib/upgrade-survivor/probe-gateway.mjs "${readyz_probe_args[@]}"

echo "Checking gateway RPC status..."
CURRENT_PHASE="status"
status_start="$(node -e "process.stdout.write(String(Date.now()))")"
if ! mindcore_e2e_maybe_timeout "$command_timeout" mindcore gateway status --url "ws://127.0.0.1:$PORT" --token "$GATEWAY_AUTH_TOKEN_REF" --require-rpc --timeout 30000 --json >"$MINDCORE_UPGRADE_SURVIVOR_ARTIFACT_ROOT/status.json" 2>"$MINDCORE_UPGRADE_SURVIVOR_ARTIFACT_ROOT/status.err"; then
  echo "gateway status failed" >&2
  mindcore_e2e_print_log "$MINDCORE_UPGRADE_SURVIVOR_ARTIFACT_ROOT/status.err" >&2
  mindcore_e2e_print_log "$GATEWAY_LOG" >&2
  mindcore_e2e_print_log "$SYSTEMCTL_SHIM_DAEMON_LOG" >&2
  exit 1
fi
status_end="$(node -e "process.stdout.write(String(Date.now()))")"
status_seconds=$(((status_end - status_start + 999) / 1000))
if [ "$status_seconds" -gt "$STATUS_BUDGET" ]; then
  if ! node scripts/lib/check-limits.mts scripts/e2e/upgrade-survivor-docker.sh "Upgrade status budget" "gateway status exceeded survivor budget: ${status_seconds}s > ${STATUS_BUDGET}s"; then
    mindcore_e2e_print_log "$MINDCORE_UPGRADE_SURVIVOR_ARTIFACT_ROOT/status.json" >&2
    exit 1
  fi
fi
node scripts/e2e/lib/upgrade-survivor/assertions.mjs assert-status-json "$MINDCORE_UPGRADE_SURVIVOR_ARTIFACT_ROOT/status.json"

echo "Upgrade survivor Docker E2E passed scenario=${MINDCORE_UPGRADE_SURVIVOR_SCENARIO:-base} updateRestartMode=${UPDATE_RESTART_MODE} startup=${startup_summary} status=${status_seconds}s."
run_completed="1"
'
run_completed="1"
