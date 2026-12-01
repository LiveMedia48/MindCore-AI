import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { mkdir, writeFile, chmod } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { mindCoreConfigSchema, parseConfig } from "./config.js";

export function configFilePath(): string {
  return resolve(process.env.MINDCORE_CONFIG ?? "./.mindcore/config.json");
}

/** Interactive first-run setup. Secrets are referenced by environment variable and never written. */
export async function runSetupWizard(): Promise<void> {
  const terminal = createInterface({ input: stdin, output: stdout });
  try {
    stdout.write("\nMindCore AI — Advanced Setup\n");
    stdout.write("Configure the model endpoint, runtime, and safe defaults. API keys are not stored in this file.\n\n");
    const ask = async (label: string, fallback: string): Promise<string> => {
      const answer = (await terminal.question(`${label} [${fallback}]: `)).trim();
      return answer || fallback;
    };
    const baseUrl = await ask("OpenAI-compatible API base URL", "https://api.openai.com/v1");
    const model = await ask("Default model ID", "gpt-4.1-mini");
    const apiKeyEnv = await ask("Environment variable containing API key (blank is valid for local models)", "OPENAI_API_KEY");
    const dataDir = await ask("MindCore data directory", "./.mindcore");
    const maxTurnsText = await ask("Maximum agent turns (1-64)", "12");
    const toolTimeoutText = await ask("Tool timeout in milliseconds (100-600000)", "30000");
    const requireApprovalText = await ask("Require approval before tool execution? (yes/no)", "yes");
    const config = parseConfig({
      dataDir,
      logLevel: "info",
      provider: { kind: "openai-compatible", baseUrl, apiKeyEnv, model, timeoutMs: 120000 },
      runtime: { maxTurns: Number(maxTurnsText), toolTimeoutMs: Number(toolTimeoutText) },
      security: { requireToolApproval: !/^no$/i.test(requireApprovalText), allowRemoteGateway: false }
    });
    const file = configFilePath();
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify(config, null, 2) + "\n", { encoding: "utf8", mode: 0o600 });
    try { await chmod(file, 0o600); } catch { /* Windows may not support POSIX mode bits. */ }
    stdout.write(`\nSetup saved: ${file}\n`);
    stdout.write(`API key: not stored. Set ${apiKeyEnv || "(no key env)"} in your shell if your provider requires one.\n`);
    stdout.write("Next: mindcore doctor, then mindcore chat\n");
  } finally {
    terminal.close();
  }
}

export function validateSavedConfig(value: unknown): ReturnType<typeof mindCoreConfigSchema.parse> {
  return mindCoreConfigSchema.parse(value);
}
