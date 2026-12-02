import { extractErrorCode, toErrorObject } from "@openclaw/normalization-core/error-coercion";
import { formatSqliteErrorCodeSuffix } from "../infra/sqlite-error-diagnostics.js";
import { formatStateLeaseLoss } from "../shared/state-lease-loss-format.js";
import type { StateLeaseLoss } from "../shared/state-lease-loss.js";

/** Renewal diagnostics omit error prose, stacks, and database paths. */
export function formatLeaseRenewalError(error: unknown): string {
  const name = toErrorObject(error, "State lease renewal failed").name;
  const code = extractErrorCode(error);
  const safeCode = code && /^[A-Za-z0-9_-]{1,64}$/u.test(code) ? code : "unknown";
  return `errorName=${/^[A-Za-z][A-Za-z0-9_.]{0,63}$/u.test(name) ? name : "unknown"}, errorCode=${safeCode}${formatSqliteErrorCodeSuffix(error)}`;
}

export type MindCoreStateLeaseErrorCode =
  | "MINDCORE_STATE_LEASE_INVALID_INPUT"
  | "MINDCORE_STATE_LEASE_HELD"
  | "MINDCORE_STATE_LEASE_ABORTED"
  | "MINDCORE_STATE_LEASE_LOST"
  | "MINDCORE_STATE_LEASE_STORAGE_FAILED";

type MindCoreStateLeaseAcquisitionFailure =
  | { kind: "held"; holder: { owner: string; epoch: number } }
  | { kind: "store-unavailable"; reason: "sqlite-busy" | "lifecycle-busy" | "storage-error" }
  | { kind: "aborted"; reason: "caller-signal"; elapsedMs: number };

export class MindCoreStateLeaseError extends Error {
  readonly code: MindCoreStateLeaseErrorCode;
  readonly loss?: StateLeaseLoss;

  constructor(
    message: string,
    options: { code: MindCoreStateLeaseErrorCode; cause?: unknown; loss?: StateLeaseLoss },
  ) {
    super(message, { cause: options.cause });
    this.name = "MindCoreStateLeaseError";
    this.code = options.code;
    this.loss = options.loss;
  }
}

export class MindCoreStateLeaseAcquisitionError extends MindCoreStateLeaseError {
  constructor(
    label: string,
    readonly outcome: MindCoreStateLeaseAcquisitionFailure,
    cause?: unknown,
  ) {
    super(
      outcome.kind === "held"
        ? `${label} is held by ${outcome.holder.owner} (lease epoch ${outcome.holder.epoch})`
        : outcome.kind === "aborted"
          ? `${label} acquisition was aborted after ${outcome.elapsedMs} ms by caller signal`
          : `failed to acquire ${label}: store unavailable (${outcome.reason})`,
      {
        code:
          outcome.kind === "held"
            ? "MINDCORE_STATE_LEASE_HELD"
            : outcome.kind === "aborted"
              ? "MINDCORE_STATE_LEASE_ABORTED"
              : "MINDCORE_STATE_LEASE_STORAGE_FAILED",
        cause,
      },
    );
  }
}

export function toMindCoreStateLeaseVerificationError(
  identity: { scope: string; key: string; leaseLabel?: string },
  error: unknown,
): MindCoreStateLeaseError {
  return error instanceof MindCoreStateLeaseError
    ? error
    : new MindCoreStateLeaseError(
        `failed to verify ${identity.leaseLabel ?? "state lease"} ${identity.scope}/${identity.key}`,
        { code: "MINDCORE_STATE_LEASE_STORAGE_FAILED", cause: error },
      );
}

export function createMindCoreStateLeaseError(
  code: MindCoreStateLeaseErrorCode,
  message: string,
  cause?: unknown,
  loss?: StateLeaseLoss,
): MindCoreStateLeaseError {
  return new MindCoreStateLeaseError(message, { code, cause, loss });
}

export function createMindCoreStateLeaseLostError(
  identity: {
    scope: string;
    key: string;
    leaseLabel?: string;
    renewalTimer?: { dueAt?: number; lateByMs: number };
  },
  cause?: unknown,
  loss?: StateLeaseLoss,
): MindCoreStateLeaseError {
  const timer = identity.renewalTimer;
  const lateByMs = timer
    ? Math.max(timer.lateByMs, timer.dueAt === undefined ? 0 : Date.now() - timer.dueAt)
    : 0;
  const diagnostic =
    loss?.reason === "expired" && lateByMs > 0 ? { ...loss, renewalTimerLateByMs: lateByMs } : loss;
  return new MindCoreStateLeaseError(
    `${identity.leaseLabel ?? "state lease"} ${identity.scope}/${identity.key} was lost${diagnostic ? ` (${formatStateLeaseLoss(diagnostic)})` : ""}; retry the operation`,
    { code: "MINDCORE_STATE_LEASE_LOST", cause, loss: diagnostic },
  );
}

export function createMindCoreStateLeaseAbortError(
  signal: AbortSignal,
  label: string,
  leaseLabel: string,
): MindCoreStateLeaseError {
  return createMindCoreStateLeaseError(
    "MINDCORE_STATE_LEASE_ABORTED",
    `${leaseLabel} ${label} was aborted`,
    signal.reason,
  );
}

export function resolveMindCoreStateLeaseOperationError(
  operationError: unknown,
  settledError: unknown,
  authorityError: unknown,
): unknown {
  if (!(authorityError instanceof Error)) {
    return settledError;
  }
  if (settledError !== operationError && authorityError instanceof MindCoreStateLeaseError) {
    // Nested owners retain the caller's authority code and all operation/drainage causes.
    const { code, message, loss } = authorityError;
    return createMindCoreStateLeaseError(code, message, settledError, loss);
  }
  return authorityError;
}
