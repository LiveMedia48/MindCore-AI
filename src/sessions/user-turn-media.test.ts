import { describe, expect, it } from "vitest";
import { hasPersistedMedia } from "./user-turn-media.js";

describe("hasPersistedMedia", () => {
  it.each([
    ["facts-only", { __mindcore: { media: [{ path: "/media/fact.png" }] } }],
    ["url-only", { __mindcore: { media: [{ url: "https://example.test/image.png" }] } }],
    ["sparse", { __mindcore: { media: [{}, { path: "/media/sparse.png" }] } }],
    ["type-only", { __mindcore: { media: [{ contentType: "image/png" }] } }],
    ["media-only", { role: "user", content: "", __mindcore: { media: [{ kind: "image" }] } }],
  ])("recognizes $0 persisted rows", (_name, message) => {
    expect(hasPersistedMedia(message)).toBe(true);
  });

  it("rejects empty and alignment-only rows", () => {
    expect(hasPersistedMedia({ MediaPath: "/media/legacy.png" })).toBe(false);
    expect(hasPersistedMedia({ role: "user", content: "" })).toBe(false);
    expect(hasPersistedMedia({ __mindcore: { media: [{}] } })).toBe(false);
    expect(hasPersistedMedia({ __mindcore: { media: [null] } })).toBe(false);
    expect(hasPersistedMedia({ __mindcore: { media: [{ path: " ", contentType: "\t" }] } })).toBe(
      false,
    );
    expect(hasPersistedMedia({ __mindcore: { media: [{ kind: "unknown" }] } })).toBe(false);
  });
});
