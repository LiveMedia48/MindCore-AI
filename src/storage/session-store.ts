import { constants } from "node:fs";
import { mkdir, open, readdir, unlink, type FileHandle } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import type { AgentMessage } from "../core/types.js";

interface StoredSessionMessage { sessionId: string; timestamp: string; message: AgentMessage; }

export class FileSessionStore {
  readonly #directory: string;
  constructor(directory: string) { this.#directory = resolve(directory); }
  #file(sessionId: string): string {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(sessionId)) throw new Error("Invalid session id");
    const path = resolve(this.#directory, `${sessionId}.jsonl`);
    if (dirname(path) !== this.#directory) throw new Error("Session path escaped data directory");
    return path;
  }
  async list(): Promise<string[]> {
    let entries;
    try { entries = await readdir(this.#directory, { withFileTypes: true }); }
    catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") return [];
      throw error;
    }
    return entries
      .filter((entry) => entry.isFile() && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}\\.jsonl$/.test(entry.name))
      .map((entry) => entry.name.slice(0, -6))
      .sort();
  }
  async delete(sessionId: string): Promise<boolean> {
    const path = this.#file(sessionId);
    try { await unlink(path); return true; }
    catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") return false;
      throw error;
    }
  }
  async append(sessionId: string, message: AgentMessage): Promise<void> {
    const path = this.#file(sessionId);
    await mkdir(this.#directory, { recursive: true, mode: 0o700 });
    const record: StoredSessionMessage = { sessionId, timestamp: new Date().toISOString(), message };
    const flags = constants.O_APPEND | constants.O_CREAT | constants.O_WRONLY | (constants.O_NOFOLLOW ?? 0);
    const handle = await open(path, flags, 0o600);
    try { await handle.writeFile(JSON.stringify(record) + "\n", "utf8"); }
    finally { await handle.close(); }
  }
  async read(sessionId: string): Promise<AgentMessage[]> {
    const path = this.#file(sessionId);
    let handle: FileHandle | undefined;
    try {
      handle = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      const content = await handle.readFile("utf8");
      return content.split("\n").filter(Boolean).map((line) => {
        const value: unknown = JSON.parse(line);
        if (typeof value !== "object" || value === null || !("message" in value)) throw new Error("Corrupt session record");
        return (value as StoredSessionMessage).message;
      });
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") return [];
      throw error;
    } finally {
      await handle?.close();
    }
  }
}
