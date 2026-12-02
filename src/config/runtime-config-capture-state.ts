import { freezeJsonSnapshot } from "../shared/immutable-data.js";
import { cloneConfigWithResolutionFacts } from "./resolution-facts.js";
import { runtimeConfigPublication } from "./runtime-config-publication.js";
import type { MindCoreConfig } from "./types.mindcore.js";

type RuntimeConfigCapture = Readonly<{
  source: MindCoreConfig;
  origin: MindCoreConfig;
  /** Explicit live readers retain the owner selected before preparation yields. */
  runtimeOwned: boolean;
}>;

const captures = new WeakMap<MindCoreConfig, RuntimeConfigCapture>();

export function getRuntimeConfigCapture(
  config: MindCoreConfig | undefined,
): RuntimeConfigCapture | undefined {
  return config ? captures.get(config) : undefined;
}

const publishedSources = new WeakMap<MindCoreConfig, MindCoreConfig>();

/**
 * Record the authored source last published with a runtime config object, without cloning it.
 * Holders of an older generation then project their own source, not a newer one. Unlike a
 * capture, the config stays mutable: callers that need an isolated pair still capture it.
 */
export function recordPublishedRuntimeConfigSource(
  config: MindCoreConfig,
  source: MindCoreConfig,
): void {
  publishedSources.set(config, source);
}

export function getPublishedRuntimeConfigSource(
  config: MindCoreConfig | undefined,
): MindCoreConfig | undefined {
  return config ? publishedSources.get(config) : undefined;
}

/** Freeze a selected runtime/source pair before its publication owner yields. */
export function captureRuntimeConfigWithSource(
  config: MindCoreConfig,
  source: MindCoreConfig,
  runtimeOwner = runtimeConfigPublication.current?.config,
): MindCoreConfig {
  const clone = (value: MindCoreConfig) =>
    freezeJsonSnapshot(cloneConfigWithResolutionFacts(value));
  const captured = clone(config);
  const capturedSource = source === config ? captured : clone(source);
  captures.set(captured, {
    source: capturedSource,
    origin: config,
    runtimeOwned: config === runtimeOwner,
  });
  if (capturedSource !== captured) {
    captures.set(capturedSource, {
      source: capturedSource,
      origin: source,
      runtimeOwned: source === runtimeOwner,
    });
  }
  return captured;
}

export type CapturedRuntimeConfigRead = { config: MindCoreConfig; env: NodeJS.ProcessEnv };
