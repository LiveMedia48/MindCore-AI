import { z } from "zod";

export const mindCoreConfigSchema = z.object({
  dataDir: z.string().min(1).default("./.mindcore"),
  logLevel: z.enum(["debug", "info", "warn", "error"]).default("info"),
  provider: z.object({
    kind: z.enum(["openai-compatible"]).default("openai-compatible"),
    baseUrl: z.string().url(),
    apiKeyEnv: z.string().min(1).default("OPENAI_API_KEY"),
    model: z.string().min(1),
    timeoutMs: z.number().int().min(1000).max(600000).default(120000)
  }),
  runtime: z.object({ maxTurns: z.number().int().min(1).max(64).default(12), toolTimeoutMs: z.number().int().min(100).max(600000).default(30000) }).default({ maxTurns: 12, toolTimeoutMs: 30000 }),
  security: z.object({ requireToolApproval: z.boolean().default(true), allowRemoteGateway: z.boolean().default(false) }).default({ requireToolApproval: true, allowRemoteGateway: false })
});

export type MindCoreConfig = z.infer<typeof mindCoreConfigSchema>;
export function parseConfig(input: unknown): MindCoreConfig { return mindCoreConfigSchema.parse(input); }
