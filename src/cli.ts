#!/usr/bin/env node
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { join } from "node:path";
import { parseConfig } from "./config.js";
import { AgentRuntime } from "./core/agent-runtime.js";
import { OpenAICompatibleAdapter } from "./providers/openai-compatible.js";
import { FileSessionStore } from "./storage/session-store.js";
import type { AgentMessage } from "./core/types.js";

function loadConfig() {
  return parseConfig({
    dataDir: process.env.MINDCORE_DATA_DIR ?? "./.mindcore",
    logLevel: process.env.MINDCORE_LOG_LEVEL ?? "info",
    provider: {
      kind: "openai-compatible",
      baseUrl: process.env.MINDCORE_BASE_URL ?? "https://api.openai.com/v1",
      apiKeyEnv: process.env.MINDCORE_API_KEY_ENV ?? "OPENAI_API_KEY",
      model: process.env.MINDCORE_MODEL ?? "gpt-4.1-mini",
      timeoutMs: Number(process.env.MINDCORE_TIMEOUT_MS ?? "120000")
    },
    runtime: { maxTurns: Number(process.env.MINDCORE_MAX_TURNS ?? "12") },
    security: { requireToolApproval: process.env.MINDCORE_TOOL_APPROVAL !== "false", allowRemoteGateway: false }
  });
}

async function chat(sessionId: string): Promise<void> {
  const config = loadConfig();
  const apiKey = process.env[config.provider.apiKeyEnv];
  const adapter = new OpenAICompatibleAdapter({ baseUrl: config.provider.baseUrl, ...(apiKey ? { apiKey } : {}), timeoutMs: config.provider.timeoutMs });
  const store = new FileSessionStore(join(config.dataDir, "sessions"));
  const runtime = new AgentRuntime(adapter, new (await import("./core/tool-registry.js")).ToolRegistry());
  const history = await store.read(sessionId);
  const terminal = createInterface({ input: stdin, output: stdout });
  stdout.write(`MindCore AI | model: ${config.provider.model} | session: ${sessionId}\nType /exit to quit.\n\n`);
  try {
    while (true) {
      const input = (await terminal.question("you> ")).trim();
      if (input === "/exit" || input === "/quit") break;
      if (!input) continue;
      const userMessage: AgentMessage = { role: "user", content: input };
      history.push(userMessage);
      await store.append(sessionId, userMessage);
      const result = await runtime.run({
        sessionId, model: config.provider.model,
        messages: [{ role: "system", content: "You are MindCore AI, a helpful assistant. Be accurate, concise, and clear." }, ...history],
        maxTurns: config.runtime.maxTurns
      });
      const reply = [...result.messages].reverse().find((message) => message.role === "assistant" && !message.toolCalls?.length);
      if (reply) { stdout.write(`\nmindcore> ${reply.content}\n\n`); history.push(reply); await store.append(sessionId, reply); }
    }
  } finally { terminal.close(); }
}

async function main(): Promise<void> {
  const command = process.argv[2] ?? "help";
  if (command === "version" || command === "--version" || command === "-v") { stdout.write("MindCore AI 0.2.0\n"); return; }
  if (command === "doctor") {
    const config = loadConfig();
    const hasKey = Boolean(process.env[config.provider.apiKeyEnv]);
    stdout.write("MindCore configuration: valid\n");
    stdout.write(`Provider endpoint: ${config.provider.baseUrl}\nModel: ${config.provider.model}\nAPI key present: ${hasKey ? "yes" : "no (may be valid for local providers)"}\n`);
    return;
  }
  if (command === "chat") { await chat(process.argv[3] ?? "default"); return; }
  stdout.write(["MindCore AI", "", "Commands:", "  mindcore chat [session-id]  Start an interactive AI session", "  mindcore doctor              Validate local configuration", "  mindcore version             Show version", "  mindcore help                Show this help", "", "Configure a provider with environment variables. See .env.example."].join("\n") + "\n");
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`MindCore error: ${message}`);
  process.exitCode = 1;
});
