import { expect, it } from "vitest";
import { findSourceImportBackedges } from "../../../test/helpers/source-import-closure.js";

it("keeps database registration independent of schema and ownership operation runtimes", () => {
  expect(
    findSourceImportBackedges("src/cli/program/register.database.ts", [
      "src/state/mindcore-agent-schema-inspection.ts",
      "src/state/mindcore-database-preflight.ts",
      "src/state/mindcore-state-db-maintenance.ts",
      "src/state/mindcore-state-ownership-operations.ts",
      "src/state/mindcore-state-ownership.ts",
    ]),
  ).toEqual([]);
});
