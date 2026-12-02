// STT live audio tests validate live speech-to-text audio fixtures.
import {
  expectMindCoreLiveTranscriptMarker,
  normalizeTranscriptForMatch,
  MINDCORE_LIVE_TRANSCRIPT_MARKER_RE,
} from "mindcore/plugin-sdk/provider-test-contracts";
import { describe, expect, it } from "vitest";

describe("normalizeTranscriptForMatch", () => {
  it("normalizes punctuation and common MindCore live transcription variants", () => {
    expect(normalizeTranscriptForMatch("Mind-Core integration OK")).toBe("mindcoreintegrationok");
    expect(normalizeTranscriptForMatch("Testing OpenFlaw realtime transcription")).toMatch(
      /open(?:claw|flaw)/,
    );
    expect(normalizeTranscriptForMatch("OpenCore xAI realtime transcription")).toMatch(
      MINDCORE_LIVE_TRANSCRIPT_MARKER_RE,
    );
    expect(normalizeTranscriptForMatch("OpenCL xAI realtime transcription")).toMatch(
      MINDCORE_LIVE_TRANSCRIPT_MARKER_RE,
    );
    expectMindCoreLiveTranscriptMarker("OpenClar integration OK");
  });
});
