import { assertSessionEntryCurrentAdmission } from "../config/sessions/session-entry-current-admission.js";
import type { SessionEntryCurrentCheck } from "../config/sessions/session-entry-current.types.js";
import { createSqliteWorkerOperationAdmission } from "../infra/sqlite-worker-operation-admission.js";
import { executeExistingMindCoreStateRead } from "../state/mindcore-state-db-readonly.js";
import type { MindCoreStateDatabaseOptions } from "../state/mindcore-state-db.js";
import { captureMindCoreStateWorkerContext } from "../state/mindcore-state-worker-context.js";
import { runMindCoreStateWorkerOperation } from "../state/mindcore-state-worker-store.js";
import {
  observeSessionUpstreamPresence,
  withSessionUpstreamPublication,
} from "./session-upstream-links-publication.js";
import type { SessionUpstreamLink } from "./session-upstream-links.kernel.js";
import type { SessionUpstreamSettlement } from "./session-upstream-links.worker-contract.js";

export type SessionUpstreamLinkReadSource = ReturnType<typeof captureSessionUpstreamLinkReadSource>;

/** Missing-path admissions may later promote; this read keeps its original physical source. */
export function captureSessionUpstreamLinkReadSource() {
  const context = captureMindCoreStateWorkerContext();
  return {
    context,
    present: context.admission.identity.key.startsWith("file:"),
    assertCurrent() {
      context.admission.assertCurrent();
    },
  };
}

export async function prepareSessionUpstreamLink(
  source: SessionUpstreamLinkReadSource,
  sessionKey: string,
  agentId: string,
): Promise<SessionUpstreamLink | undefined> {
  source.assertCurrent();
  if (!source.present) {
    return undefined;
  }
  const { context } = source;
  const result = await executeExistingMindCoreStateRead(
    { path: context.admission.databasePath, env: context.environment },
    { type: "sessionUpstream.read", input: { sessionKey, agentId } },
    { context, current: true },
  );
  source.assertCurrent();
  if (!result) {
    throw new Error("Session upstream source is unavailable");
  }
  return result.link;
}

/** Local history effects consume live writer facts after one asynchronous preparation. */
export async function prepareSessionUpstreamPresence(
  source: SessionUpstreamLinkReadSource,
  sessionKey: string,
  agentId: string,
) {
  const presence = observeSessionUpstreamPresence(source.context, sessionKey, agentId);
  try {
    const link = await prepareSessionUpstreamLink(source, sessionKey, agentId);
    presence.seed(link !== undefined);
    return {
      link,
      current: presence.current,
      [Symbol.dispose]: presence.release,
    };
  } catch (error) {
    presence.release();
    throw error;
  }
}

export function settleSessionUpstreamLink(
  expected: SessionUpstreamLink,
  settlement: SessionUpstreamSettlement,
  options: MindCoreStateDatabaseOptions & {
    assertCurrent: () => void;
    sessionEntryCurrent?: SessionEntryCurrentCheck;
  },
): Promise<boolean> {
  const context = captureMindCoreStateWorkerContext(options);
  const { assertCurrent, sessionEntryCurrent } = options;
  const input = {
    expected,
    settlement,
    sessionEntryCurrentSource: sessionEntryCurrent?.source,
  };
  return runMindCoreStateWorkerOperation(
    context,
    (scope) => scope.execute({ type: "sessionUpstream.settle", input }),
    {
      assertCurrent,
      createAdmission: withSessionUpstreamPublication(
        () => ({
          nativeLocations: [context.admission.databasePath],
          admission: createSqliteWorkerOperationAdmission((request, grant) => {
            if (request.stage !== "transaction" && request.stage !== "commit") {
              throw new Error("Upstream settlement requires transaction admission");
            }
            context.admission.assertCurrent();
            assertCurrent();
            assertSessionEntryCurrentAdmission(request, sessionEntryCurrent);
            grant();
          }),
        }),
        context,
      ),
    },
  );
}
