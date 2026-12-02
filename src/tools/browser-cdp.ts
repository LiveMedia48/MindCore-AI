import { z } from "zod";
import type { ToolDefinition, ToolContext } from "../core/types.js";

export interface BrowserTarget {
  id: string;
  type: string;
  title?: string;
  url?: string;
  webSocketDebuggerUrl?: string;
}

export function validateBrowserEndpoint(value: string): URL {
  let url: URL;
  try { url = new URL(value); } catch { throw new Error("Browser CDP endpoint must be a valid URL"); }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Browser CDP endpoint must use HTTP or HTTPS");
  if (!["localhost", "127.0.0.1", "::1"].includes(url.hostname)) {
    throw new Error("Browser CDP endpoint must be bound to localhost; remote browser endpoints are blocked");
  }
  if (url.username || url.password) throw new Error("Credentials must not be embedded in the Browser CDP endpoint");
  return url;
}

export function validateNavigationUrl(value: string): URL {
  let url: URL;
  try { url = new URL(value); } catch { throw new Error("Navigation URL must be an absolute URL"); }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Browser navigation is limited to HTTP and HTTPS URLs");
  }
  if (url.username || url.password) throw new Error("URLs containing embedded credentials are not allowed");
  return url;
}

interface CdpMessageEvent { data: string | ArrayBuffer | Blob; }
interface CdpSocket {
  onopen: (() => void) | null;
  onerror: (() => void) | null;
  onmessage: ((event: CdpMessageEvent) => void) | null;
  onclose: (() => void) | null;
  send(data: string): void;
  close(): void;
}
type CdpSocketConstructor = new (url: string) => CdpSocket;

async function readTargets(endpoint: URL): Promise<BrowserTarget[]> {
  const response = await fetch(new URL("/json/list", endpoint), { signal: AbortSignal.timeout(5_000) });
  if (!response.ok) throw new Error(`Browser debugging endpoint returned HTTP ${response.status}`);
  const value: unknown = await response.json();
  if (!Array.isArray(value)) throw new Error("Browser debugging endpoint returned an invalid target list");
  return value.filter((item): item is BrowserTarget =>
    Boolean(item && typeof item === "object" && (item as BrowserTarget).type === "page" &&
      typeof (item as BrowserTarget).id === "string" && typeof (item as BrowserTarget).webSocketDebuggerUrl === "string"));
}

async function sendCdp(target: BrowserTarget, method: string, params: Record<string, unknown> = {}): Promise<unknown> {
  const socketConstructor = (globalThis as typeof globalThis & { WebSocket?: CdpSocketConstructor }).WebSocket;
  if (!socketConstructor) throw new Error("This Node.js runtime does not provide WebSocket; use Node.js 22 or newer");
  const wsUrl = new URL(target.webSocketDebuggerUrl!);
  if (wsUrl.protocol !== "ws:" && wsUrl.protocol !== "wss:") throw new Error("Browser target returned an invalid WebSocket URL");
  if (!["localhost", "127.0.0.1", "::1"].includes(wsUrl.hostname)) throw new Error("Browser target WebSocket must be local");
  const socket = new socketConstructor(wsUrl.toString());
  const id = Math.floor(Math.random() * 1_000_000_000) + 1;
  return await new Promise<unknown>((resolve, reject) => {
    const timer = setTimeout(() => { socket.close(); reject(new Error(`Browser command ${method} timed out`)); }, 10_000);
    const finish = (error?: Error, result?: unknown) => {
      clearTimeout(timer);
      socket.onmessage = null;
      socket.onerror = null;
      socket.onclose = null;
      socket.close();
      if (error) reject(error); else resolve(result);
    };
    socket.onerror = () => finish(new Error("Could not connect to the local browser debugging socket"));
    socket.onclose = () => finish(new Error("Browser debugging socket closed before responding"));
    socket.onmessage = (event) => {
      let message: { id?: number; result?: unknown; error?: { message?: string } };
      try { message = JSON.parse(String(event.data)) as typeof message; }
      catch { return; }
      if (message.id !== id) return;
      if (message.error) finish(new Error(message.error.message ?? `Browser command ${method} failed`));
      else finish(undefined, message.result);
    };
    socket.onopen = () => socket.send(JSON.stringify({ id, method, params }));
  });
}

const inputSchema = z.object({
  action: z.enum(["tabs", "navigate", "snapshot", "click", "type", "press"]),
  targetId: z.string().min(1).max(128).optional(),
  url: z.string().max(4096).optional(),
  selector: z.string().min(1).max(1000).optional(),
  text: z.string().max(10_000).optional(),
  key: z.enum(["ENTER", "TAB", "ESC", "BACKSPACE", "ARROWUP", "ARROWDOWN", "ARROWLEFT", "ARROWRIGHT"]).optional()
}).strict();

type BrowserInput = z.infer<typeof inputSchema>;

export function createBrowserTools(endpointValue: string): ToolDefinition<BrowserInput>[] {
  const endpoint = validateBrowserEndpoint(endpointValue);
  return [{
    name: "browser.cdp",
    description: "Control a locally running Chromium browser through its explicitly enabled Chrome DevTools Protocol endpoint. Actions: tabs, navigate, snapshot, click, type, press. Every action requires user approval. Navigation accepts only HTTP(S).",
    requiresApproval: true,
    inputSchema,
    jsonSchema: {
      type: "object",
      additionalProperties: false,
      required: ["action"],
      properties: {
        action: { type: "string", enum: ["tabs", "navigate", "snapshot", "click", "type", "press"] },
        targetId: { type: "string", description: "Optional page target ID returned by tabs" },
        url: { type: "string", description: "Required for navigate; HTTP or HTTPS only" },
        selector: { type: "string", description: "Required for click; CSS selector" },
        text: { type: "string", description: "Required for type; text to insert into the focused element" },
        key: { type: "string", enum: ["ENTER", "TAB", "ESC", "BACKSPACE", "ARROWUP", "ARROWDOWN", "ARROWLEFT", "ARROWRIGHT"] }
      }
    },
    async execute(input: BrowserInput, _context: ToolContext): Promise<string> {
      const targets = await readTargets(endpoint);
      if (input.action === "tabs") {
        return JSON.stringify(targets.map(({ id, title, url }) => ({ id, title: title ?? "", url: url ?? "" })), null, 2);
      }
      const target = input.targetId ? targets.find((item) => item.id === input.targetId) : targets[0];
      if (!target) throw new Error(input.targetId ? "Requested browser tab was not found" : "No open browser tab was found");
      if (input.action === "navigate") {
        if (!input.url) throw new Error("navigate requires url");
        const url = validateNavigationUrl(input.url);
        await sendCdp(target, "Page.navigate", { url: url.toString() });
        return `Navigation requested: ${url.toString()}`;
      }
      if (input.action === "snapshot") {
        await sendCdp(target, "Runtime.enable");
        const result = await sendCdp(target, "Runtime.evaluate", {
          expression: "document.body ? document.body.innerText : document.documentElement.innerText",
          returnByValue: true,
          awaitPromise: true
        }) as { result?: { value?: unknown; description?: string } };
        const text = typeof result?.result?.value === "string" ? result.result.value : result?.result?.description ?? "";
        return text.slice(0, 12_000) || "[Page contains no readable text]";
      }
      if (input.action === "click") {
        if (!input.selector) throw new Error("click requires selector");
        await sendCdp(target, "Runtime.enable");
        const expression = `(() => { const element = document.querySelector(${JSON.stringify(input.selector)}); if (!element) return "NOT_FOUND"; element.click(); return "CLICKED"; })()`;
        const result = await sendCdp(target, "Runtime.evaluate", { expression, returnByValue: true }) as { result?: { value?: unknown } };
        if (result?.result?.value === "NOT_FOUND") throw new Error("No element matched the supplied CSS selector");
        return "Clicked the matching element";
      }
      if (input.action === "type") {
        if (input.text === undefined) throw new Error("type requires text");
        await sendCdp(target, "Input.insertText", { text: input.text });
        return `Inserted ${input.text.length} characters into the focused element`;
      }
      if (input.action === "press") {
        if (!input.key) throw new Error("press requires key");
        const keys: Record<NonNullable<BrowserInput["key"]>, { key: string; code: string; keyCode: number }> = {
          ENTER: { key: "Enter", code: "Enter", keyCode: 13 },
          TAB: { key: "Tab", code: "Tab", keyCode: 9 },
          ESC: { key: "Escape", code: "Escape", keyCode: 27 },
          BACKSPACE: { key: "Backspace", code: "Backspace", keyCode: 8 },
          ARROWUP: { key: "ArrowUp", code: "ArrowUp", keyCode: 38 },
          ARROWDOWN: { key: "ArrowDown", code: "ArrowDown", keyCode: 40 },
          ARROWLEFT: { key: "ArrowLeft", code: "ArrowLeft", keyCode: 37 },
          ARROWRIGHT: { key: "ArrowRight", code: "ArrowRight", keyCode: 39 }
        };
        const key = keys[input.key];
        await sendCdp(target, "Input.dispatchKeyEvent", { type: "keyDown", ...key });
        await sendCdp(target, "Input.dispatchKeyEvent", { type: "keyUp", ...key });
        return `Pressed ${input.key}`;
      }
      throw new Error("Unsupported browser action");
    }
  }];
}
