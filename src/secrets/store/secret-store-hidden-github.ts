import { registerSecretValueForRedaction } from "../../logging/secret-redaction-registry.js";
import {
  captureMindCoreStateReadWorkerContext,
  captureMindCoreStateWorkerContext,
} from "../../state/mindcore-state-worker-context.js";
import { runMindCoreStateWorkerOperation } from "../../state/mindcore-state-worker-store.js";
import { observeSecretStoreMutation } from "./secret-store-changes.js";
import {
  assertHiddenGitHubSecretRecordName,
  hiddenGitHubStoreKindFromPrefix,
  type HiddenGitHubStorePrefix,
} from "./secret-store-github-names.js";
import { assertSecretStoreValueLength } from "./secret-store-value.js";

/** Writes one hidden GitHub authorization record through its shared-state owner. */
export async function writeHiddenGitHubSecretRecord(params: {
  name: string;
  value: string;
  expectedValue?: string;
}): Promise<void> {
  assertHiddenGitHubSecretRecordName(params.name);
  assertSecretStoreValueLength(params.value, "secret");
  const context = captureMindCoreStateWorkerContext();
  await observeSecretStoreMutation(
    runMindCoreStateWorkerOperation(context, (scope) =>
      scope.execute({
        type: "githubSecrets.write",
        input: {
          name: params.name,
          value: params.value,
          expectedValue: params.expectedValue,
          now: Date.now(),
        },
      }),
    ),
    context.admission.databasePath,
    [params.name],
  );
  registerSecretValueForRedaction(params.value);
}

/** Reads one exact live hidden GitHub authorization record. */
export async function readHiddenGitHubSecretRecord(params: {
  name: string;
}): Promise<string | undefined> {
  assertHiddenGitHubSecretRecordName(params.name);
  const context = captureMindCoreStateReadWorkerContext();
  const value = await runMindCoreStateWorkerOperation(
    context,
    (scope) =>
      scope.execute({
        type: "githubSecrets.read",
        input: { name: params.name, now: Date.now() },
      }),
    { existingOnly: true },
  );
  if (value !== undefined) {
    registerSecretValueForRedaction(value);
  }
  return value;
}

/** Lists each live hidden authorization record in one owner snapshot. */
export async function listHiddenGitHubSecretRecords(params: {
  prefix?: HiddenGitHubStorePrefix;
}): Promise<Array<{ name: string; value: string }>> {
  if (params.prefix !== undefined) {
    hiddenGitHubStoreKindFromPrefix(params.prefix);
  }
  const context = captureMindCoreStateReadWorkerContext();
  const rows =
    (await runMindCoreStateWorkerOperation(
      context,
      (scope) =>
        scope.execute({
          type: "githubSecrets.list",
          input: { prefix: params.prefix, now: Date.now() },
        }),
      { existingOnly: true },
    )) ?? [];
  for (const row of rows) {
    registerSecretValueForRedaction(row.value);
  }
  return rows;
}

/** Hard-deletes one exact hidden GitHub authorization record. */
export async function deleteHiddenGitHubSecretRecord(params: { name: string }): Promise<void> {
  assertHiddenGitHubSecretRecordName(params.name);
  const context = captureMindCoreStateWorkerContext();
  await observeSecretStoreMutation(
    runMindCoreStateWorkerOperation(context, (scope) =>
      scope.execute({
        type: "githubSecrets.delete",
        input: { name: params.name },
      }),
    ),
    context.admission.databasePath,
    [params.name],
  );
}
