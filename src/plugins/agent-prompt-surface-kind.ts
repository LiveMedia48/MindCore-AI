import type { AgentPromptSurfaceKind } from "./types.js";

/** Normalizes legacy prompt surface names to current MindCore surface names. */
export function normalizeAgentPromptSurfaceKind(
  surface: AgentPromptSurfaceKind,
): AgentPromptSurfaceKind {
  return surface === "pi_main" ? "mindcore_main" : surface;
}

/** True when a prompt surface targets the main MindCore prompt. */
export function isMindCoreMainPromptSurface(surface: AgentPromptSurfaceKind): boolean {
  return normalizeAgentPromptSurfaceKind(surface) === "mindcore_main";
}
