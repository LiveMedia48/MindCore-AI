import { isDeepStrictEqual } from "node:util";
import { isRecord } from "@openclaw/normalization-core/record-coerce";
import {
  isMindCoreDeliveryMirrorAssistantMessage,
  MINDCORE_TRANSCRIPT_ARTIFACT_API,
} from "../../shared/transcript-only-mindcore-assistant.js";

export function messagesMatchForIdempotentReplay(stored: unknown, candidate: unknown): boolean {
  const storedDelivery = isRecord(stored) ? stored.mindcoreDelivery : undefined;
  // Shipped core and SDK mirrors did not retain URLs. Compare their original representation
  // without rewriting accepted bytes; an explicit mediaUrls field stays strict.
  const legacyMediaMirror =
    isRecord(stored) &&
    isMindCoreDeliveryMirrorAssistantMessage(stored) &&
    (stored.api === MINDCORE_TRANSCRIPT_ARTIFACT_API || stored.api === "openai-responses") &&
    (storedDelivery === undefined ||
      (isRecord(storedDelivery) && !Object.hasOwn(storedDelivery, "mediaUrls")));
  const serializedShape = (message: unknown, projectLegacyMedia = false): unknown => {
    if (!isRecord(message)) {
      return message;
    }
    const { timestamp: _timestamp, ...stable } = message;
    if (
      projectLegacyMedia &&
      isRecord(stable.mindcoreDelivery) &&
      Array.isArray(stable.mindcoreDelivery.mediaUrls) &&
      stable.mindcoreDelivery.mediaUrls.every((url) => typeof url === "string")
    ) {
      const { mediaUrls: _mediaUrls, ...delivery } = stable.mindcoreDelivery;
      if (storedDelivery === undefined && Object.keys(delivery).length === 0) {
        delete stable.mindcoreDelivery;
      } else {
        stable.mindcoreDelivery = delivery;
      }
    }
    const serialized = JSON.stringify(stable);
    return serialized === undefined ? undefined : JSON.parse(serialized);
  };
  return isDeepStrictEqual(serializedShape(stored), serializedShape(candidate, legacyMediaMirror));
}
