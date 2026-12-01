import type { MemoryRecord } from "../storage/memory-store.js";
import type { VectorMemoryRecord } from "../storage/vector-memory-store.js";

export interface RankedVectorMemory extends VectorMemoryRecord { score: number; }

interface ContextItem { source: "keyword" | "semantic"; id: string; content: string; score?: number; rankScore: number; }

function normalize(content: string): string { return content.replace(/\s+/g, " ").trim().toLowerCase(); }

function rankHybrid(keywordRecords: MemoryRecord[], vectorRecords: RankedVectorMemory[]): ContextItem[] {
  const byContent = new Map<string, ContextItem>();
  keywordRecords.forEach((record, index) => {
    const key = normalize(record.content);
    if (!key) return;
    const item: ContextItem = { source: "keyword", id: record.id, content: record.content, rankScore: 1 / (60 + index + 1) };
    const existing = byContent.get(key);
    if (!existing || existing.source === "semantic") byContent.set(key, item);
  });
  vectorRecords.forEach((record, index) => {
    const key = normalize(record.content);
    if (!key || byContent.has(key)) return;
    const similarity = Math.max(0, Math.min(1, record.score));
    byContent.set(key, { source: "semantic", id: record.id, content: record.content, score: record.score, rankScore: 1 / (60 + index + 1) + similarity * 0.01 });
  });
  return [...byContent.values()].sort((left, right) => right.rankScore - left.rankScore || (Number(right.source === "keyword") - Number(left.source === "keyword")));
}

export function buildMemoryContext(
  keywordRecords: MemoryRecord[],
  vectorRecords: RankedVectorMemory[],
  maxChars = 6000
): string {
  if (!Number.isInteger(maxChars) || maxChars < 256 || maxChars > 32_000) throw new Error("maxChars must be between 256 and 32000");
  const entries: string[] = [];
  let remaining = maxChars;
  for (const item of rankHybrid(keywordRecords, vectorRecords)) {
    const prefix = item.source === "semantic" ? `[semantic ${(item.score ?? 0).toFixed(3)}]` : "[keyword]";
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
