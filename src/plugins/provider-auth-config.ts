import { expectDefined } from "@openclaw/normalization-core";
import {
  createInvalidConfigError,
  formatInvalidConfigDetails,
} from "../config/io.invalid-config.js";
import type { ConfigWriteOptions } from "../config/io.js";
import { applyMergePatch, createMergePatch, mergePatchConflicts } from "../config/merge-patch.js";
import type { ConfigFileSnapshot, MindCoreConfig } from "../config/types.mindcore.js";
import { ProviderAuthConfigApplyError } from "../shared/provider-auth-result.js";
import { transformConfigWithPendingPluginInstalls } from "./install-record-commit.js";
import {
  applyProviderAuthConfigPatchWithNormalization,
  normalizeProviderAuthRows,
} from "./provider-auth-choice-helpers.js";

const patchOptions = { mergeObjectArraysById: true };

export function createProviderAuthConfigPatch(base: MindCoreConfig, next: MindCoreConfig) {
  return createMergePatch(
    applyProviderAuthConfigPatchWithNormalization(base, {}),
    applyProviderAuthConfigPatchWithNormalization(next, {}),
    patchOptions,
  );
}

/** Replay completed provider setup against current authored settings, without replaying login. */
export async function writeProviderAuthConfig(params: {
  config: MindCoreConfig;
  configSnapshot: ConfigFileSnapshot;
  configPatch: unknown;
  credentialsSaved: boolean;
  finalizeConfig?: (next: MindCoreConfig, current: MindCoreConfig) => MindCoreConfig;
  beforeCommit?: () => void;
  writeOptions?: ConfigWriteOptions;
}): Promise<MindCoreConfig> {
  // This is an RFC delta, not a whole auth result: never seed it with source rows.
  const configPatch = normalizeProviderAuthRows(params.configPatch);
  const loginConfig = applyProviderAuthConfigPatchWithNormalization(params.config, {});
  const sourceConfig = applyProviderAuthConfigPatchWithNormalization(
    params.configSnapshot.sourceConfig,
    {},
  );
  const runtimeConfig = applyProviderAuthConfigPatchWithNormalization(
    params.configSnapshot.runtimeConfig,
    {},
  );
  try {
    const written = await transformConfigWithPendingPluginInstalls({
      base: "source",
      writeOptions: { ...params.writeOptions, beforeCommit: params.beforeCommit },
      transform: (current, { snapshot }) => {
        if (!snapshot.valid) {
          throw createInvalidConfigError(
            snapshot.path,
            formatInvalidConfigDetails(snapshot.issues),
          );
        }
        params.beforeCommit?.();
        let next = applyProviderAuthConfigPatchWithNormalization(current, {});
        if (configPatch) {
          if (
            (mergePatchConflicts(loginConfig, runtimeConfig, configPatch, patchOptions) &&
              mergePatchConflicts(loginConfig, sourceConfig, configPatch, patchOptions)) ||
            mergePatchConflicts(sourceConfig, next, configPatch, patchOptions)
          ) {
            throw new Error(
              "Provider settings changed during sign-in. Review the current settings and retry.",
            );
          }
          // SAFETY: The patch derives from typed config; the config owner validates it before writing.
          next = applyMergePatch(next, configPatch, patchOptions) as MindCoreConfig;
        }
        next = params.finalizeConfig ? params.finalizeConfig(next, current) : next;
        next = applyProviderAuthConfigPatchWithNormalization(next, {});
        return { nextConfig: next, result: next };
      },
    });
    return expectDefined(written.result, "provider config mutation result");
  } catch (error) {
    if (!params.credentialsSaved) {
      throw error;
    }
    throw new ProviderAuthConfigApplyError(error);
  }
}
