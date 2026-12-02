// Full registration composes the same host operations supplied to a cold capability catalog.
import { resolveAgentDir } from "mindcore/plugin-sdk/agent-scope-runtime";
import { formatErrorMessage } from "mindcore/plugin-sdk/error-runtime";
import type { PluginCapabilityCatalogHostContext } from "mindcore/plugin-sdk/plugin-entry";
import {
  isProviderAuthProfileConfigured,
  isProviderAuthProfileConfiguredAsync,
  resolveProviderAuthProfileApiKey,
} from "mindcore/plugin-sdk/provider-auth";
import {
  createProviderHttpError,
  readProviderJsonResponse,
  readProviderTextResponse,
  resolveProviderRequestHeaders,
} from "mindcore/plugin-sdk/provider-http";
import {
  captureWsEventAsync,
  createDebugProxyWebSocketAgent,
  resolveDebugProxySettings,
} from "mindcore/plugin-sdk/proxy-capture";
import { createRealtimeTranscriptionWebSocketSession } from "mindcore/plugin-sdk/realtime-transcription-session";
import { warn } from "mindcore/plugin-sdk/runtime-env";
import { redactSensitiveText } from "mindcore/plugin-sdk/security-runtime";
import { fetchWithSsrFGuard } from "mindcore/plugin-sdk/ssrf-runtime";

export const openAIRealtimeHost = {
  resolveAgentDir,
  // Retained for public synchronous SDK calls through 2026-12-31.
  isProviderAuthProfileConfigured,
  isProviderAuthProfileConfiguredAsync,
  resolveProviderAuthProfileApiKey,
  resolveProviderRequestHeaders,
  createRealtimeTranscriptionWebSocketSession,
  captureWsEventAsync,
  createDebugProxyWebSocketAgent,
  resolveDebugProxySettings,
  fetchWithSsrFGuard,
  createProviderHttpError,
  readProviderJsonResponse,
  readProviderTextResponse,
  formatErrorMessage,
  warn,
  redactSensitiveText,
} satisfies Omit<
  PluginCapabilityCatalogHostContext,
  | "isProviderApiKeyConfigured"
  | "isProviderApiKeyConfiguredAsync"
  | "resolveApiKeyForProvider"
  | "captureWsEvent"
>;

export type OpenAIRealtimeHost = typeof openAIRealtimeHost;
