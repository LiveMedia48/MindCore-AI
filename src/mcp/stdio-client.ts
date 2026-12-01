import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createInterface, type Interface } from "node:readline";

export interface McpStdioClientOptions {
  command: string;
  args?: string[];
  cwd?: string;
  env?: Record<string, string>;
  requestTimeoutMs?: number;
  maxResponseBytes?: number;
}

interface PendingRequest {
  resolve(value: unknown): void;
  reject(error: Error): void;
  timer: ReturnType<typeof setTimeout>;
  signal?: AbortSignal;
  onAbort?: () => void;
}

export interface McpToolDescription {
  name: string;
  description?: string;
  inputSchema: Record<string, unknown>;
}

export class McpStdioClient {
  readonly #options: Required<Pick<McpStdioClientOptions, "requestTimeoutMs" | "maxResponseBytes">> & McpStdioClientOptions;
  #child: ChildProcessWithoutNullStreams | undefined;
  #lines: Interface | undefined;
  #nextId = 1;
  readonly #pending = new Map<number, PendingRequest>();
  #connected = false;

  constructor(options: McpStdioClientOptions) {
    if (!options.command.trim()) throw new Error("MCP server command is required");
    this.#options = { ...options, requestTimeoutMs: options.requestTimeoutMs ?? 30_000, maxResponseBytes: options.maxResponseBytes ?? 4 * 1024 * 1024 };
    if (!Number.isInteger(this.#options.requestTimeoutMs) || this.#options.requestTimeoutMs < 100 || this.#options.requestTimeoutMs > 600_000) throw new Error("MCP requestTimeoutMs must be between 100 and 600000");
    if (!Number.isInteger(this.#options.maxResponseBytes) || this.#options.maxResponseBytes < 1024 || this.#options.maxResponseBytes > 32 * 1024 * 1024) throw new Error("MCP maxResponseBytes must be between 1024 and 33554432");
  }

  async connect(): Promise<void> {
    if (this.#child) throw new Error("MCP client is already started");
    const child = spawn(this.#options.command, this.#options.args ?? [], {
      cwd: this.#options.cwd,
      env: { ...process.env, ...this.#options.env },
      shell: false,
      stdio: ["pipe", "pipe", "pipe"]
    });
    this.#child = child;
    child.stderr.on("data", () => undefined);\n    this.#lines = createInterface({ input: child.stdout });
    this.#lines.on("line", (line) => this.#handleLine(line));
    child.on("error", (error) => this.#failPending(error));
    child.on("exit", (code, signal) => {
      this.#connected = false;
      this.#failPending(new Error(`MCP server exited (code=${code ?? "null"}, signal=${signal ?? "none"})`));
    });
    try {
      await this.#request("initialize", {
        protocolVersion: "2025-03-26",
        capabilities: {},
        clientInfo: { name: "mindcore-ai", version: "0.2.0" }
      });
      this.#notify("notifications/initialized", {});
      this.#connected = true;
    } catch (error) {
      await this.close();
      throw error;
    }
  }

  async listTools(signal?: AbortSignal): Promise<McpToolDescription[]> {
    this.#assertConnected();
    const result = await this.#request("tools/list", {}, signal) as { tools?: unknown };
    if (!result || !Array.isArray(result.tools)) throw new Error("MCP server returned an invalid tools/list result");
    return result.tools.map((value) => {
      if (!value || typeof value !== "object") throw new Error("MCP server returned an invalid tool definition");
      const tool = value as Partial<McpToolDescription>;
      if (typeof tool.name !== "string" || !tool.name || !tool.inputSchema || typeof tool.inputSchema !== "object") {
        throw new Error("MCP server returned a tool without a valid name or inputSchema");
      }
      return { name: tool.name, ...(typeof tool.description === "string" ? { description: tool.description } : {}), inputSchema: tool.inputSchema };
    });
  }

  async callTool(name: string, argumentsValue: unknown, signal?: AbortSignal): Promise<unknown> {
    this.#assertConnected();
    if (!name.trim()) throw new Error("MCP tool name is required");
    const result = await this.#request("tools/call", { name, arguments: argumentsValue }, signal) as { isError?: boolean; content?: unknown[]; structuredContent?: unknown };
    if (result?.isError) throw new Error(`MCP tool "${name}" reported an error: ${JSON.stringify(result.content ?? [])}`);
    return result;
  }

  async close(): Promise<void> {
    const child = this.#child;
    this.#connected = false;
    this.#child = undefined;
    this.#lines?.close();
    this.#lines = undefined;
    this.#failPending(new Error("MCP client closed"));
    if (!child || child.exitCode !== null) return;
    child.stdin.end();
    child.kill("SIGTERM");
    await new Promise<void>((resolveClose) => {
      if (child.exitCode !== null) { resolveClose(); return; }
      const timer = setTimeout(() => { child.kill("SIGKILL"); resolveClose(); }, 2000);
      child.once("exit", () => { clearTimeout(timer); resolveClose(); });
    });
  }

  #assertConnected(): void {
    if (!this.#connected || !this.#child) throw new Error("MCP client is not connected");
  }

  #notify(method: string, params: unknown): void {
    const child = this.#child;
    if (!child || child.killed) throw new Error("MCP server process is not running");
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n");
  }

  #request(method: string, params: unknown, signal?: AbortSignal): Promise<unknown> {
    const child = this.#child;
    if (!child || child.killed) return Promise.reject(new Error("MCP server process is not running"));
    if (signal?.aborted) return Promise.reject(signal.reason ?? new Error("MCP request aborted"));
    const id = this.#nextId++;
    return new Promise((resolveRequest, rejectRequest) => {
      const timer = setTimeout(() => {
        this.#pending.delete(id);
        signal?.removeEventListener("abort", onAbort);
        rejectRequest(new Error(`MCP request timed out: ${method}`));
      }, this.#options.requestTimeoutMs);
      const onAbort = () => {
        clearTimeout(timer);
        this.#pending.delete(id);
        this.#notify("notifications/cancelled", { requestId: id, reason: "Request aborted by caller" });
        rejectRequest(signal?.reason ?? new Error("MCP request aborted"));
      };
      this.#pending.set(id, { resolve: resolveRequest, reject: rejectRequest, timer, ...(signal ? { signal, onAbort } : {}) });
      signal?.addEventListener("abort", onAbort, { once: true });
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n", (error) => {
        if (error) {
          clearTimeout(timer);
          signal?.removeEventListener("abort", onAbort);
          this.#pending.delete(id);
          rejectRequest(error);
        }
      });
    });
  }

  #handleLine(line: string): void {
    if (Buffer.byteLength(line, "utf8") > this.#options.maxResponseBytes) {
      this.#failPending(new Error("MCP server response exceeded the configured size limit"));
      return;
    }
    let message: unknown;
    try { message = JSON.parse(line); } catch {
      this.#failPending(new Error("MCP server emitted invalid JSON-RPC data on stdout"));
      return;
    }
    if (!message || typeof message !== "object" || !("id" in message) || typeof message.id !== "number") return;
    const id = message.id;
    const pending = this.#pending.get(id);
    if (!pending) return;
    this.#pending.delete(id);
    clearTimeout(pending.timer);
    if (pending.signal && pending.onAbort) pending.signal.removeEventListener("abort", pending.onAbort);
    if ("error" in message && message.error && typeof message.error === "object") {
      const rpcError = message.error as { code?: number; message?: string };
      pending.reject(new Error(`MCP error ${rpcError.code ?? "unknown"}: ${rpcError.message ?? "Unknown error"}`));
    } else {
      pending.resolve("result" in message ? message.result : undefined);
    }
  }

  #failPending(error: Error): void {
    for (const pending of this.#pending.values()) {
      clearTimeout(pending.timer);
      if (pending.signal && pending.onAbort) pending.signal.removeEventListener("abort", pending.onAbort);
      pending.reject(error);
    }
    this.#pending.clear();
  }
}
