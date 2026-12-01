import type { MemoryRecord } from "../storage/memory-store.js";
import type { VectorMemoryRecord } from "../storage/vector-memory-store.js";

export interface RankedVectorMemory extends VectorMemoryRecord { score: number; }

export function buildMemoryContext(
  keywordRecords: MemoryRecord[],
  vectorRecords: RankedVectorMemory[],
  maxChars = 6000
): string {
  if (!Number.isInteger(maxChars) || maxChars < 256 || maxChars > 32_000) throw new Error("maxChars must be between 256 and 32000");
  const entries: string[] = [];
  const seen = new Set<string>();
  let remaining = maxChars;
  for (const item of [
    ...keywordRecords.map((record) => ({ source: "keyword", id: record.id, content: record.content })),
    ...vectorRecords.map((record) => ({ source: "semantic", id: record.id, content: record.content, score: record.score }))
  ]) {
    const key = item.content.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const prefix = item.source === "semantic" ? `[semantic ${item.score.toFixed(3)}]` : "[keyword]";
    const line = `- ${prefix} ${item.content.replace(/\s+/g, " ").trim()}`;
    if (line.length > remaining) {
      if (remaining > 80) entries.push(line.slice(0, remaining - 1) + "…");
      break;
    }
    entries.push(line);
    remaining -= line.length + 1;
  }
  return entries.join("\n");
}
