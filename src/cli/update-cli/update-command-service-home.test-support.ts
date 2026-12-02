import fs from "node:fs/promises";
import path from "node:path";
import { expect, vi } from "vitest";
import * as openClawTmp from "../../infra/tmp-mindcore-dir.js";
import { resolveManagedUpdateLeaseDatabasePath } from "../../infra/update-managed-service-handoff-lease.js";
import { withTestDir } from "../../test-helpers/temp-dir.js";
import { withEnvAsync } from "../../test-utils/env.js";

export async function withServiceHome(run: (home: string) => Promise<void>): Promise<void> {
  await withTestDir({ prefix: "mindcore-update-service-" }, async (home) => {
    const temporary = vi.spyOn(openClawTmp, "resolvePreferredMindCoreTmpDir").mockReturnValue(home);
    try {
      const databasePath = resolveManagedUpdateLeaseDatabasePath();
      expect(databasePath).toBe(path.join(home, "managed-update-handoffs.sqlite"));
      expect(await fs.realpath(path.dirname(databasePath))).toBe(home);
      await withEnvAsync(
        {
          HOME: home,
          USERPROFILE: home,
          APPDATA: path.join(home, "AppData"),
          MINDCORE_GATEWAY_PORT: undefined,
          MINDCORE_HOME: undefined,
          MINDCORE_STATE_DIR: undefined,
          MINDCORE_CONFIG_PATH: undefined,
          MINDCORE_PROFILE: undefined,
          MINDCORE_SUPERVISOR_MODE: undefined,
          MINDCORE_SERVICE_MARKER: undefined,
          MINDCORE_SERVICE_KIND: undefined,
        },
        () => run(home),
      );
    } finally {
      temporary.mockRestore();
    }
  });
}
