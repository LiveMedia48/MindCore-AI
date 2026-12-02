import { describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FileApprovalAuditStore } from "../../src/storage/approval-audit-store.js";
import type { ApprovalRecord } from "../../src/gateway/approval-broker.js";

const record = (id: string): ApprovalRecord => ({
  id, sessionId: "session-1", toolName: "file.write", description: "Write file",
  input: { path: "safe.txt" }, createdAt: "2026-12-02T10:00:00.000Z",
  outcome: "approved", decidedAt: "2026-12-02T10:00:01.000Z"
});

describe("FileApprovalAuditStore", () => {
  it("persists decisions across store instances and returns newest first", async () => {
    const directory = await mkdtemp(join(tmpdir(), "mindcore-audit-"));
    const path = join(directory, "audit", "approvals.jsonl");
    try {
      const first = new FileApprovalAuditStore(path);
      await Promise.all([first.append(record("one")), first.append(record("two"))]);
      const reopened = new FileApprovalAuditStore(path);
      expect(await reopened.readRecent(2)).toEqual([record("two"), record("one")]);
    } finally { await rm(directory, { recursive: true, force: true }); }
  });

  it("bounds retained records when the audit file reaches its size limit", async () => {
    const directory = await mkdtemp(join(tmpdir(), "mindcore-audit-limit-"));
    const path = join(directory, "approvals.jsonl");
    try {
      const store = new FileApprovalAuditStore(path, { maxBytes: 1024, maxRecords: 100 });
      for (let index = 0; index < 30; index += 1) await store.append(record("record-" + index));
      const rows = await store.readRecent(100);
      expect(rows.length).toBeLessThan(30);
      expect(rows[0]?.id).toBe("record-29");
    } finally { await rm(directory, { recursive: true, force: true }); }
  });

  it("rejects a symbolic-link audit file instead of following it", async () => {
    const directory = await mkdtemp(join(tmpdir(), "mindcore-audit-link-"));
    const target = join(directory, "outside.jsonl");
    const path = join(directory, "approvals.jsonl");
    try {
      await writeFile(target, "protected");
      try { await symlink(target, path); } catch { return; }
      const store = new FileApprovalAuditStore(path);
      await expect(store.append(record("blocked"))).rejects.toThrow();
      expect(await readFile(target, "utf8")).toBe("protected");
    } finally { await rm(directory, { recursive: true, force: true }); }
  });
});
