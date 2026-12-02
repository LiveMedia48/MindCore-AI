import type { ToolDefinition } from "./types.js";

export interface ToolPolicyOptions { allow?: string[]; deny?: string[]; requireApprovalForAll?: boolean; }
export interface ToolPolicyDecision { allowed: boolean; requiresApproval: boolean; reason?: string; }

export class ToolPolicy {
  readonly #allow: Set<string> | undefined;
  readonly #deny: Set<string>;
  readonly #requireApprovalForAll: boolean;
  constructor(options: ToolPolicyOptions = {}) {
    this.#allow = options.allow ? new Set(options.allow) : undefined;
    this.#deny = new Set(options.deny ?? []);
    this.#requireApprovalForAll = options.requireApprovalForAll ?? false;
  }
  evaluate(tool: ToolDefinition<unknown>): ToolPolicyDecision {
    if (this.#deny.has(tool.name)) return { allowed: false, requiresApproval: false, reason: "Tool is explicitly denied by policy" };
    if (this.#allow && !this.#allow.has(tool.name)) return { allowed: false, requiresApproval: false, reason: "Tool is not included in the allowlist" };
    return { allowed: true, requiresApproval: this.#requireApprovalForAll || Boolean(tool.requiresApproval) };
  }
}
