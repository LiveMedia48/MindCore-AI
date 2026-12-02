import { registerSecretValueForRedaction } from "../../logging/secret-redaction-registry.js";
import { executeExistingMindCoreStateRead } from "../../state/mindcore-state-db-readonly.js";
import {
  captureMindCoreStateReadWorkerContext,
  captureMindCoreStateWorkerContext,
} from "../../state/mindcore-state-worker-context.js";
import { runMindCoreStateWorkerOperation } from "../../state/mindcore-state-worker-store.js";
import { secretStoreWriteAdmission } from "./secret-store-admission.js";
import type { TemplateClawHubCredentialTarget } from "./secret-store-clawhub-template.worker.js";

export async function readPersonalTemplateClawHubToken({
  profileId,
  baseUrl,
}: TemplateClawHubCredentialTarget): Promise<string | undefined> {
  const context = captureMindCoreStateReadWorkerContext();
  const reply = await executeExistingMindCoreStateRead(
    { path: context.admission.databasePath, env: context.environment },
    { type: "templateClawHub.read", input: { profileId, baseUrl } },
    { context, current: true },
  );
  if (reply?.value !== undefined) {
    registerSecretValueForRedaction(reply.value);
  }
  context.admission.assertCurrent();
  return reply?.value;
}

/** Private sign-in does not change team aliases or publish a generic secrets event. */
export async function savePersonalTemplateClawHubToken(
  {
    profileId,
    baseUrl,
    assertCurrent,
  }: TemplateClawHubCredentialTarget & { assertCurrent: () => void },
  value: string,
): Promise<void> {
  registerSecretValueForRedaction(value);
  const context = captureMindCoreStateWorkerContext();
  await runMindCoreStateWorkerOperation(
    context,
    (scope) =>
      scope.execute({ type: "templateClawHub.write", input: { profileId, baseUrl, value } }),
    secretStoreWriteAdmission(context, assertCurrent),
  );
}
