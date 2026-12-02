#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const mindcore = fileURLToPath(new URL("../../../mindcore.mjs", import.meta.url));
const result = spawnSync(process.execPath, [mindcore, ...process.argv.slice(2)], {
  env: process.env,
  stdio: "inherit",
});

if (result.error) {
  process.stderr.write(`Unable to run the bundled MindCore CLI: ${result.error.message}\n`);
}
process.exit(result.status ?? 1);
