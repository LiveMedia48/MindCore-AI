import { describe, expect, it } from "vitest";
import { buildMemoryContext } from "../../src/memory/context-builder.js";

describe("buildMemoryContext", () => {
  it("combines and deduplicates keyword and semantic matches", () => {
    const result = buildMemoryContext(
      [{ id: "k1", content: "The workshop opens at 9 AM", tags: [], createdAt: "2026-01-01" }],
      [{ id: "v1", content: "The workshop opens at 9 AM", embedding: [1], createdAt: "2026-01-01", score: 0.99 }, { id: "v2", content: "The user prefers concise summaries", embedding: [0], createdAt: "2026-01-02", score: 0.8 }]
    );
    expect(result).toContain("[keyword] The workshop opens at 9 AM");
    expect(result).toContain("[semantic 0.800] The user prefers concise summaries");
    expect(result.match(/The workshop opens at 9 AM/g)).toHaveLength(1);
  });

  it("enforces the context size limit", () => {
    const result = buildMemoryContext([{ id: "k", content: "x".repeat(1000), tags: [], createdAt: "2026-01-01" }], [], 256);
    expect(result.length).toBeLessThanOrEqual(256);
  });
});
