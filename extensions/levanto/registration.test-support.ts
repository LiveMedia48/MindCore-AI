import type { MindCorePluginApi } from "mindcore/plugin-sdk/plugin-entry";
import { createTestPluginApi } from "mindcore/plugin-sdk/plugin-test-api";
import { vi } from "vitest";
import plugin from "./index.js";

export function registerLevantoTestProvider(
  getImageMetadata: MindCorePluginApi["runtime"]["media"]["getImageMetadata"],
) {
  const registerDecisionProvider = vi.fn<MindCorePluginApi["registerDecisionProvider"]>();
  const api = createTestPluginApi({ id: "levanto", registerDecisionProvider });
  api.runtime.media = {
    getImageMetadata,
    loadWebMedia: vi.fn(),
    detectMime: vi.fn(),
    mediaKindFromMime: vi.fn(),
    isVoiceCompatibleAudio: vi.fn(),
    resizeToJpeg: vi.fn(),
  };
  plugin.register(api);
  return registerDecisionProvider.mock.calls[0]?.[0];
}
