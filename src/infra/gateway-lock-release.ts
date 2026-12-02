import type { MindCoreDatabaseMaintenanceScope } from "../state/mindcore-state-db-async-lifecycle.js";
import {
  joinMindCoreStateDatabaseBorrowers,
  releaseMindCoreStateDatabaseCustody,
} from "../state/mindcore-state-db-cache.js";
import type { GatewayLockRole } from "./gateway-lock-payload.js";
import type { GatewayOwnerLease } from "./gateway-owner-lease.js";

/** Keep physical custody until the final lease write and native consumers settle. */
export async function drainGatewayLockResources(
  lease: GatewayOwnerLease | undefined,
  maintenance: Pick<MindCoreDatabaseMaintenanceScope, "close"> | undefined,
  role: GatewayLockRole,
): Promise<void> {
  await lease?.release();
  if (role === "gateway") {
    await joinMindCoreStateDatabaseBorrowers();
  }
  await maintenance?.close();
  if (role === "gateway") {
    await releaseMindCoreStateDatabaseCustody();
  }
}
