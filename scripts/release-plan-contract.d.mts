import type {
  ReleaseValidationIntent,
  ReleaseValidationProfile,
  ReleaseValidationPurpose,
} from "./release-validation-intent.mjs";

export type ReleasePlanPurpose = ReleaseValidationPurpose;

export type ReleasePlan = {
  schema: "mindcore.release-plan.v1";
  release_id: string;
  version: string;
  tag: string | null;
  candidate_sha: string;
  target_context_ref: string;
  purpose: ReleasePlanPurpose;
  tooling: {
    repository: "mindcore/mindcore";
    workflow_path: ".github/workflows/full-release-validation.yml";
    ref: string;
    sha: string;
  };
  validation: {
    intent: ReleaseValidationIntent;
    profile: ReleaseValidationProfile;
    soak: boolean;
    allowed_groups: string[];
  };
  inventory: {
    packages: Array<{ name: string; version: string; targets: Array<"clawhub" | "npm"> }>;
    platforms: Array<{ id: string; source: string }>;
  };
};

export type ReleasePlanLock = {
  schema: "mindcore.release-plan-lock.v1";
  digest: string;
  plan: ReleasePlan;
};

export const RELEASE_PLAN_SCHEMA: "mindcore.release-plan.v1";
export function validateReleasePlan(value: unknown): ReleasePlan;
export function canonicalReleasePlanJson(value: unknown): string;
export function createReleasePlanLock(value: unknown): ReleasePlanLock;
export function canonicalReleasePlanLockJson(value: unknown): string;
export function parseReleasePlanLockJson(text: string): ReleasePlanLock;
