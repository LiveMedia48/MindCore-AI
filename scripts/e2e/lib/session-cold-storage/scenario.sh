#!/usr/bin/env bash
set -euo pipefail
case "${MINDCORE_FROZEN_TARGET_SESSION_COLD_STORAGE_MODE:-required}" in
  required | legacy) ;;
  unsupported)
    echo "NOT RUN: cold transcript storage is unavailable in the selected frozen target"
    exit 0
    ;;
  *) echo "invalid frozen session cold-storage mode" >&2; exit 2 ;;
esac
source scripts/lib/mindcore-e2e-instance.sh

proof_dir="$(mktemp -d /tmp/mindcore-cold-storage-e2e.XXXXXX)"
export HOME="$proof_dir/home"
export MINDCORE_STATE_DIR="$proof_dir/state"
export MINDCORE_CONFIG_PATH="$MINDCORE_STATE_DIR/mindcore.json"
export MINDCORE_TEST_WORKSPACE_DIR="$proof_dir/workspace"
export MINDCORE_GATEWAY_TOKEN="cold-storage-e2e-token"
export MINDCORE_SKIP_CHANNELS=1 MINDCORE_SKIP_CRON=1 MINDCORE_SKIP_CANVAS_HOST=1
export MINDCORE_SKIP_GMAIL_WATCHER=1 MINDCORE_DISABLE_BONJOUR=1
export PORT=18789
mkdir -p "$HOME" "$MINDCORE_STATE_DIR" "$MINDCORE_TEST_WORKSPACE_DIR"
entry="$(mindcore_e2e_resolve_entrypoint)"
gateway_pid=""
gateway_log="$proof_dir/gateway.log"
cleanup() {
  mindcore_e2e_stop_process "$gateway_pid"
  rm -rf "$proof_dir"
}
trap cleanup EXIT
dump_debug_logs() {
  mindcore_e2e_dump_logs "$gateway_log"
}
mindcore_e2e_enable_failure_diagnostics

client() { node scripts/e2e/lib/session-cold-storage/client.mjs "$1" "$entry" "$proof_dir"; }
start_gateway() {
  gateway_pid="$(mindcore_e2e_start_gateway "$entry" "$PORT" "$gateway_log")"
  mindcore_e2e_wait_gateway_ready "$gateway_pid" "$gateway_log" 300 "$PORT"
}
client seed
start_gateway
client exercise
kill -0 "$gateway_pid"
mindcore_e2e_stop_process "$gateway_pid"
start_gateway
client restart
mindcore_e2e_stop_process "$gateway_pid"
rm -rf "$MINDCORE_STATE_DIR"
export MINDCORE_STATE_DIR="$proof_dir/recovered"
export MINDCORE_CONFIG_PATH="$MINDCORE_STATE_DIR/mindcore.json"
start_gateway
client recovered
echo "Cold transcript storage Docker E2E passed"
