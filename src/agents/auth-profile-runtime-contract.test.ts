// Attempt composition lives in command/attempt-execution.cli.test.ts; keep this matrix runtime-free.
import {
  AUTH_PROFILE_RUNTIME_CONTRACT as contract,
  createAuthAliasManifestRegistry,
} from "mindcore/plugin-sdk/agent-runtime-test-contracts";
import { describe, expect, it } from "vitest";
import type { MindCoreConfig } from "../config/types.mindcore.js";
import { configFor } from "./model-auth.fixtures.test-support.js";
import { buildAgentRuntimeAuthPlan } from "./runtime-plan/auth.js";

const workspaceDir = "/tmp/mindcore-auth-contract";
const authAliasMetadata = {
  plugins: createAuthAliasManifestRegistry().plugins,
};

function providerRuntimeConfig(provider: string, runtime: string): MindCoreConfig {
  return configFor(provider, "https://api.mindcore.test/v1", {
    agentRuntime: { id: runtime },
  });
}

describe("Auth profile runtime contract - embedded MindCore and CLI adapter", () => {
  const {
    openAiProvider: openai,
    codexCliProvider: cli,
    openAiCodexProvider: legacy,
    codexHarnessProvider: harness,
    openAiProfileId: profile,
    openAiCodexProfileId: legacyProfile,
  } = contract;
  type PlanOptions = {
    config?: MindCoreConfig;
    runtime?: string;
    source?: "user";
    rejected?: boolean;
  };
  const codexConfig = providerRuntimeConfig(openai, "codex");
  const mindcore = { config: providerRuntimeConfig(openai, "mindcore"), runtime: "mindcore" };
  const native = { config: providerRuntimeConfig(harness, "codex"), runtime: "codex" };
  it.each<[string, string, string, PlanOptions?]>([
    [cli, cli, legacyProfile],
    [cli, openai, profile],
    [contract.claudeCliProvider, legacy, legacyProfile, { config: codexConfig, rejected: true }],
    [legacy, legacy, legacyProfile],
    [legacy, cli, legacyProfile],
    [openai, openai, profile, mindcore],
    [openai, legacy, legacyProfile, { runtime: "codex" }],
    [harness, legacy, legacyProfile, native],
    [openai, legacy, legacyProfile, { config: codexConfig, runtime: "codex", source: "user" }],
  ])("forwards %s auth from %s profile %s (%j)", (provider, auth, profileId, options = {}) => {
    const plan = buildAgentRuntimeAuthPlan({
      provider,
      authProfileProvider: auth,
      sessionAuthProfileId: profileId,
      sessionAuthProfileSource: options.source,
      config: options.config ?? {},
      metadataSnapshot: authAliasMetadata,
      workspaceDir,
      harnessRuntime: options.runtime,
    });
    expect(plan.providerForAuth).toBe(provider === cli || provider === legacy ? openai : provider);
    expect(plan.forwardedAuthProfileId).toBe(options.rejected ? undefined : profileId);
    if (options.source) {
      expect(plan.forwardedAuthProfileSource).toBe(options.source);
    }
  });
});
