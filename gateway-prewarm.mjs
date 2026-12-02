import { flushCompileCache } from "node:module";
import { fileURLToPath } from "node:url";
import { resolveMindCoreCliRespawn } from "./cli-invocation.mjs";
import {
  enableMindCoreCompileCache,
  resolveMindCoreCompileCacheDirectory,
  resolveMindCoreCompileCacheRespawnEnv,
} from "./node-compile-cache.mjs";

const directory = resolveMindCoreCompileCacheDirectory({
  installRoot: fileURLToPath(new URL(".", import.meta.url)),
  prewarm: true,
});
const respawnEnv = resolveMindCoreCompileCacheRespawnEnv({ directory });
if (respawnEnv) {
  const { runRespawnedChild } = await import("./node-runtime-recovery.mjs");
  await runRespawnedChild(
    resolveMindCoreCliRespawn({
      entryPath: fileURLToPath(import.meta.url),
      execArgv: [],
      args: [],
      env: respawnEnv,
    }),
  );
} else if (directory) {
  enableMindCoreCompileCache({ directory });
  // Import only: do not start a Gateway or read its configuration/state.
  await import("./dist/gateway-prewarm.js");
  flushCompileCache();
}
