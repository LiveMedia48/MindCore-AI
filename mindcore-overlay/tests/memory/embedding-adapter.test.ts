import { describe, expect, it } from "vitest";
import { OpenAICompatibleEmbeddingAdapter } from "../../src/memory/embedding-adapter.js";

describe("OpenAICompatibleEmbeddingAdapter", () => {
  it("requests an embedding vector from the configured model", async () => {
    let sent: Record<string, unknown> | undefined;
    const adapter = new OpenAICompatibleEmbeddingAdapter({
      baseUrl: "https://provider.example/v1",
      model: "embedding-test",
      fetch: async (_input, init) => {
        sent = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return Response.json({ data: [{ embedding: [0.1, 0.2, 0.3] }] });
      }
    });
    await expect(adapter.embed("hello")).resolves.toEqual([0.1, 0.2, 0.3]);
    expect(sent).toEqual({ model: "embedding-test", input: "hello" });
  });

  it("rejects malformed embedding responses", async () => {
    const adapter = new OpenAICompatibleEmbeddingAdapter({
      baseUrl: "https://provider.example/v1",
      model: "embedding-test",
      fetch: async () => Response.json({ data: [{ embedding: ["bad"] }] })
    });
    await expect(adapter.embed("hello")).rejects.toThrow(/invalid vector/);
  });
});
