import "mindcore/plugin-sdk/compiled-subprocess-testing";
import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.doUnmock("mindcore/plugin-sdk/realtime-transcription");
  vi.resetModules();
});

it("constructs the provider without importing the broad transcription SDK", async () => {
  vi.resetModules();
  vi.doMock("mindcore/plugin-sdk/realtime-transcription", () => {
    throw new Error("provider construction imported the broad transcription SDK");
  });

  const { createRealtimeTranscriptionWebSocketSession } =
    await import("mindcore/plugin-sdk/realtime-transcription-session");
  const { buildDeepgramRealtimeTranscriptionProvider } =
    await import("./realtime-transcription-provider-factory.js");
  const provider = buildDeepgramRealtimeTranscriptionProvider({
    createRealtimeTranscriptionWebSocketSession,
    isProviderAuthProfileConfiguredAsync: async () => false,
    resolveProviderAuthProfileApiKey: async () => undefined,
  });
  expect(provider.id).toBe("deepgram");
  expect(provider.aliases).toContain("deepgram-realtime");
  expect(provider.createSession).toBeTypeOf("function");
});
