# Semantic Memory

MindCore supports an optional embedding-backed vector memory store.

## Configuration

Set an embedding model supported by the same OpenAI-compatible endpoint:

```bash
export MINDCORE_EMBEDDING_MODEL=text-embedding-3-small
```

The provider API key is read from the configured `MINDCORE_API_KEY_ENV` variable. Local OpenAI-compatible embedding endpoints can omit a key if their server does not require one.

## Commands

```bash
pnpm dev memory vector-add "The project uses a Telegram bot with sender allowlisting."
pnpm dev memory vector-search "How is Telegram access protected?"
pnpm dev memory vector-list
pnpm dev memory vector-forget <record-id>
```

Vector records are stored separately under `.mindcore/vector-memory/records.json`. Existing keyword memory commands remain unchanged. Interactive CLI chat automatically retrieves up to five keyword matches and, when an embedding model is configured, up to five semantic matches; a bounded context builder deduplicates and injects them into the system context as untrusted reference data.

## Retrieval behavior and limits

- The store embeds each memory chunk and query, then ranks records using cosine similarity.
- Top-K and minimum-score filters are supported by the library API.
- Embedding dimensions must remain consistent for a store. Use the same embedding model for writes and queries.
- Long vector memories are split into overlapping chunks (default 1200 characters with 160-character overlap), preferring paragraph/sentence boundaries. Chunk metadata includes a parent group ID; `vector-forget <parent-id>` removes the whole group. Chunk embeddings are prepared before a single atomic store update, so a failed embedding does not leave a partial group.
- Optional TTL expiry is stored as `expiresAt`. Expired records are excluded from list/search and can be physically removed with `mindcore memory vector-purge-expired`. Add a TTL with `mindcore memory vector-add --ttl-days 30 <text>`; the CLI accepts 1–3650 days. Listing, forgetting, and purging records do not require an embedding model or API key; adding and searching do.
- Add and forget operations are serialized within each store instance to avoid same-instance lost updates. This is not a distributed lock; do not share one vector file across multiple concurrently writing processes.
- Keyword and vector results are merged with reciprocal-rank fusion plus a bounded cosine-similarity boost. Exact normalized duplicates keep the keyword record, and the final context remains character-bounded. This is an initial hybrid ranker, not a learned reranker. Chunking, reranking, retention policies, and index compaction are not yet implemented.
- The selected embedding provider receives memory and query text. Do not store secrets or sensitive personal data in memory.
