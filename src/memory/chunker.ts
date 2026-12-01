export interface TextChunk { index: number; content: string; }

export function chunkText(text: string, chunkSize = 1200, overlap = 160): TextChunk[] {
  if (!Number.isInteger(chunkSize) || chunkSize < 256 || chunkSize > 8_000) throw new Error("chunkSize must be between 256 and 8000");
  if (!Number.isInteger(overlap) || overlap < 0 || overlap > Math.floor(chunkSize / 2)) throw new Error("overlap must be between 0 and half of chunkSize");
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];
  if (normalized.length <= chunkSize) return [{ index: 0, content: normalized }];
  const chunks: TextChunk[] = [];
  let start = 0;
  while (start < normalized.length) {
    let end = Math.min(start + chunkSize, normalized.length);
    if (end < normalized.length) {
      const minBoundary = start + Math.floor(chunkSize * 0.55);
      const newline = normalized.lastIndexOf("\n", end);
      const sentence = Math.max(normalized.lastIndexOf(". ", end), normalized.lastIndexOf("? ", end), normalized.lastIndexOf("! ", end));
      const space = normalized.lastIndexOf(" ", end);
      const boundary = newline >= minBoundary ? newline : sentence >= minBoundary ? sentence + 1 : space >= minBoundary ? space : end;
      end = Math.max(start + 1, boundary);
    }
    const content = normalized.slice(start, end).trim();
    if (content) chunks.push({ index: chunks.length, content });
    if (end >= normalized.length) break;
    start = Math.max(start + 1, end - overlap);
  }
  return chunks;
}
