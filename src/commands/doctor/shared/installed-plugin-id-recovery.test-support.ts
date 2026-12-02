import fs from "node:fs/promises";
import path from "node:path";
import { writeFixtureJson } from "../../../cli/cli-fixtures.test-support.js";
import type { MindCoreConfig } from "../../../config/types.mindcore.js";
import type { PluginInstallRecord } from "../../../config/types.plugins.js";
import { seedInstalledPluginIndex } from "../../../plugins/test-helpers/installed-plugin-index.js";
import type { MindCoreTestState } from "../../../test-utils/mindcore-test-state.js";

/** An already published official replacement, without invoking any installer. */
export async function seedRecoveryOwner(
  state: MindCoreTestState,
  config: MindCoreConfig,
  options: { version?: string; minHostVersion?: string; root?: string } = {},
) {
  const root = options.root ?? state.statePath("extensions", "mindcore-qqbot");
  const version = options.version ?? "2.0.3";
  await fs.mkdir(root, { recursive: true });
  await fs.writeFile(path.join(root, "index.js"), "module.exports = {};\n");
  await writeFixtureJson(path.join(root, "mindcore.plugin.json"), {
    id: "mindcore-qqbot",
    legacyPluginIds: ["qqbot"],
    configSchema: { type: "object" },
  });
  await writeFixtureJson(path.join(root, "package.json"), {
    name: "@tencent-connect/mindcore-qqbot",
    version,
    mindcore: {
      extensions: ["./index.js"],
      ...(options.minHostVersion ? { install: { minHostVersion: options.minHostVersion } } : {}),
    },
  });
  const records: Record<string, PluginInstallRecord> = {
    "mindcore-qqbot": {
      source: "npm",
      spec: `@tencent-connect/mindcore-qqbot@${version}`,
      resolvedName: "@tencent-connect/mindcore-qqbot",
      resolvedSpec: `@tencent-connect/mindcore-qqbot@${version}`,
      version,
      installPath: root,
    },
  };
  await seedInstalledPluginIndex(records, { config, env: state.env });
  return { root, records };
}
