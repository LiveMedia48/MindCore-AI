import { resolveGlobalSingleton } from "../shared/global-singleton.js";

export type MindCoreDatabaseKind = "agent" | "state";
export type MindCoreDatabaseQuarantine = {
  kind: MindCoreDatabaseKind;
  quarantinedAt: number;
  reason: string;
};

export const DATABASE_QUARANTINE_READ_CLEANUP_ERROR_NAME = "MindCoreQuarantineReadCleanupError";

// Source and compiled worker modules must recognize the same cleanup error identity.
export const MindCoreQuarantineReadCleanupError = resolveGlobalSingleton(
  Symbol.for("mindcore.quarantineReadCleanupError"),
  () =>
    class QuarantineReadCleanupError extends AggregateError {
      constructor(
        errors: unknown[],
        readonly quarantine?: MindCoreDatabaseQuarantine,
      ) {
        super(errors, "MindCore quarantine reader cleanup failed.", { cause: errors[0] });
        this.name = DATABASE_QUARANTINE_READ_CLEANUP_ERROR_NAME;
      }
    },
);
export type MindCoreQuarantineReadCleanupError = InstanceType<
  typeof MindCoreQuarantineReadCleanupError
>;
