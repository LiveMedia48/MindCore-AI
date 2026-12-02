export interface EmbeddingAdapter {
  readonly provider: string;
  embed(text: string, signal?: AbortSignal): Promise<number[]>;
}

export interface OpenAICompatibleEmbeddingOptions {
  baseUrl: string;
  model: string;
  apiKey?: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
}

export class OpenAICompatibleEmbeddingAdapter implements EmbeddingAdapter {
  readonly provider = "openai-compatible";
  readonly #baseUrl: string;
  readonly #model: string;
  readonly #apiKey: string | undefined;
  readonly #timeoutMs: number;
  readonly #fetch: typeof fetch;

  constructor(options: OpenAICompatibleEmbeddingOptions) {
    const url = new URL(options.baseUrl);
    if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") throw new Error("Embedding endpoint must use HTTPS unless it is localhost");
    if (!options.model.trim()) throw new Error("Embedding model is required");
    this.#baseUrl = url.toString().replace(/\/$/, "");
    this.#model = options.model;
    this.#apiKey = options.apiKey;
    this.#timeoutMs = options.timeoutMs ?? 60_000;
    this.#fetch = options.fetch ?? fetch;
    if (!Number.isInteger(this.#timeoutMs) || this.#timeoutMs < 1000 || this.#timeoutMs > 600_000) throw new Error("Embedding timeoutMs must be between 1000 and 600000");
  }

  async embed(text: string, signal?: AbortSignal): Promise<number[]> {
    if (!text.trim()) throw new Error("Cannot embed empty text");
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(new Error("Embedding request timed out")), this.#timeoutMs);
    const requestSignal = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
    try {
      const response = await this.#fetch(`${this.#baseUrl}/embeddings`, {
        method: "POST",
        headers: { "content-type": "application/json", ...(this.#apiKey ? { authorization: `Bearer ${this.#apiKey}` } : {}) },
        body: JSON.stringify({ model: this.#model, input: text }),
        signal: requestSignal
      });
      const payload: unknown = await response.json();
      if (!response.ok) throw new Error(`Embedding provider failed: HTTP ${response.status}`);
      if (!payload || typeof payload !== "object" || !("data" in payload) || !Array.isArray(payload.data)) throw new Error("Embedding provider returned an invalid response");
      const first = payload.data[0];
      if (!first || typeof first !== "object" || !("embedding" in first) || !Array.isArray(first.embedding)) throw new Error("Embedding provider response did not contain a vector");
      const vector: unknown[] = first.embedding;
      if (!vector.length || vector.some((value: unknown) => typeof value !== "number" || !Number.isFinite(value))) throw new Error("Embedding provider returned an invalid vector");
      return vector as number[];
    } finally {
      clearTimeout(timeout);
    }
  }
}
