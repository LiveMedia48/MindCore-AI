import { createSqliteWorkerWriteAdmission } from "../../infra/sqlite-worker-store.js";
import type { MindCoreStateWorkerContext } from "../../state/mindcore-state-worker-context.types.js";

export function secretStoreWriteAdmission(
  context: MindCoreStateWorkerContext,
  assertCallerCurrent?: () => void,
) {
  const assertCurrent = () => {
    context.admission.assertCurrent();
    assertCallerCurrent?.();
  };
  return {
    assertCurrent,
    createAdmission: createSqliteWorkerWriteAdmission(assertCurrent, [
      context.admission.databasePath,
    ]),
  };
}
