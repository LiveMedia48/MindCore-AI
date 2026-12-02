import { StartupMaintenanceRequiredError } from "../infra/startup-maintenance-required.js";

export class MindCoreAgentDatabaseMediaMigrationRequiredError extends StartupMaintenanceRequiredError {
  constructor(
    readonly pathname: string,
    readonly schemaVersion: number,
  ) {
    super(
      "agent-media",
      `MindCore agent database ${pathname} uses schema version ${schemaVersion}; run mindcore doctor --fix to migrate persisted media before using it.`,
    );
    this.name = "MindCoreAgentDatabaseMediaMigrationRequiredError";
  }
}
