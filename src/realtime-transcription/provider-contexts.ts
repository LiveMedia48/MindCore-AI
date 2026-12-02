import type { MindCoreConfig } from "../config/types.mindcore.js";
import type {
  RealtimeTranscriptionProviderConfig,
  RealtimeTranscriptionSessionCallbacks,
} from "./provider-types.js";

export type RealtimeTranscriptionProviderResolveConfigContext = {
  cfg: MindCoreConfig;
  rawConfig: RealtimeTranscriptionProviderConfig;
};

export type RealtimeTranscriptionProviderConfiguredContext = {
  cfg?: MindCoreConfig;
  providerConfig: RealtimeTranscriptionProviderConfig;
  /**
   * True when config or the request names this provider. Absent when the caller is
   * choosing among candidates. A provider can count a fallback credential source
   * only when named, so that source never changes what automatic selection picks.
   */
  selectedExplicitly?: boolean;
};

/** Inputs passed to a provider when creating a transcription session. */
export type RealtimeTranscriptionSessionCreateRequest = RealtimeTranscriptionSessionCallbacks & {
  cfg?: MindCoreConfig;
  providerConfig: RealtimeTranscriptionProviderConfig;
};
