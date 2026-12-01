import { describe, expect, it } from "vitest";
import { chunkText } from "../../src/memory/chunker.js";

describe("chunkText", () => {
  it("keeps short text in one normalized chunk", () => {
    expect(chunkText("  short  note\r\n ")).toEqual([{ index: 0, content: "short  note" }]);
  });

  it("splits long text into bounded overlapping chunks", () => {
    const text = Array.from({ length: 80 }, (_, index) => "Sentence " + index + " contains useful reference information.").join(" ");
    const chunks = chunkText(text, 300, 50);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.map((chunk) => chunk.index)).toEqual(chunks.map((_, index) => index));
    expect(chunks.every((chunk) => chunk.content.length <= 300)).toBe(true);
    expect(chunks[0]?.content).toContain("Sentence 0");
    expect(chunks[chunks.length - 1]?.content).toContain("Sentence 79");
    expect(chunks[0]?.content.slice(-50)).toContain(chunks[1]?.content.slice(0, 30));
  });

  it("validates chunk size and overlap", () => {
    expect(() => chunkText("text", 100, 0)).toThrow(/chunkSize/);
    expect(() => chunkText("text", 256, 129)).toThrow(/overlap/);
  });
});
