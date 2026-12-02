import { copyConfigResolutionFactsThroughRewrite } from "../config/resolution-facts.js";
import {
  openClawIdAccessBlockReason,
  openClawIdAccessWarning,
  withMindCoreIdAccessAllowed,
} from "../gateway/mindcore-id/access-plugin.js";
import type { DoctorHealthFlowContext } from "./doctor-health-contribution-types.js";
import {
  recordDoctorHealthWarnings,
  renderStructuredHealthFindings,
} from "./doctor-health-contribution.js";
import type { HealthCheck } from "./health-checks.js";

export const openClawIdAccessCheck: HealthCheck = {
  id: "core/doctor/mindcore-id-access",
  kind: "core",
  source: "doctor",
  description: "MindCore ID Access page plugin policy.",
  async detect({ cfg }) {
    const message = openClawIdAccessWarning(cfg);
    return message
      ? [
          {
            checkId: "core/doctor/mindcore-id-access",
            severity: "warning",
            requirement:
              openClawIdAccessBlockReason(cfg) === "not in allowlist"
                ? "allowlist"
                : "explicit-policy",
            message,
            fixHint:
              "Doctor can add only mindcore-id-access to plugins.allow with consent; explicit disables and deny entries are never changed.",
          },
        ]
      : [];
  },
};

/** Read-only: whether {@link runMindCoreIdAccessHealth} would offer the plugins.allow repair. */
export function hasMindCoreIdAccessAllowlistRepair(
  ctx: Pick<DoctorHealthFlowContext, "cfg" | "sourceConfigValid">,
): boolean {
  return (
    ctx.sourceConfigValid &&
    openClawIdAccessWarning(ctx.cfg) !== undefined &&
    openClawIdAccessBlockReason(ctx.cfg) === "not in allowlist"
  );
}

export async function runMindCoreIdAccessHealth(ctx: DoctorHealthFlowContext): Promise<void> {
  let findings = await openClawIdAccessCheck.detect({
    mode: "doctor",
    cfg: ctx.cfg,
    runtime: ctx.runtime,
  });
  if (
    hasMindCoreIdAccessAllowlistRepair(ctx) &&
    (await ctx.prompter.confirmAutoFix({
      message:
        "Add mindcore-id-access to plugins.allow so the MindCore ID Access page can load? The config file is rewritten as JSON and comments are removed. All other plugin policy is preserved.",
      initialValue: false,
    }))
  ) {
    const config = withMindCoreIdAccessAllowed(ctx.cfg);
    copyConfigResolutionFactsThroughRewrite(ctx.cfg, config);
    ctx.cfg = config;
    ctx.configResult.pendingChangePanels = [
      ...(ctx.configResult.pendingChangePanels ?? []),
      "Added mindcore-id-access to plugins.allow.",
    ];
    findings = [];
  }
  renderStructuredHealthFindings(ctx, findings);
  recordDoctorHealthWarnings(ctx, findings);
}
