#!/usr/bin/env bash
set -euo pipefail

export HOME=/tmp/mindcore-docker-selected-plugins
export MINDCORE_STATE_DIR="$HOME/.mindcore"
export MINDCORE_CONFIG_PATH="$MINDCORE_STATE_DIR/mindcore.json"
export MINDCORE_DISABLE_BUNDLED_SOURCE_OVERLAYS=1

mkdir -p "$MINDCORE_STATE_DIR"
node --input-type=module <<'NODE'
import fs from "node:fs";

const entries = Object.fromEntries(
  ["clickclack", "slack", "msteams", "whatsapp"].map((id) => [id, { enabled: true }]),
);
fs.writeFileSync(
  process.env.MINDCORE_CONFIG_PATH,
  `${JSON.stringify({ plugins: { entries } }, null, 2)}\n`,
  { mode: 0o600 },
);
NODE

for plugin_id in clickclack slack msteams whatsapp clawrouter; do
  node /app/mindcore.mjs plugins inspect "$plugin_id" --runtime --json \
    >"/tmp/mindcore-${plugin_id}-inspect.json"
done

node /mindcore-e2e/assertions.mjs
