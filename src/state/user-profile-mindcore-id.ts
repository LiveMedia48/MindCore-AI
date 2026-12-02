import { executeExistingMindCoreStateRead } from "./mindcore-state-db-readonly.js";
import type { MindCoreStateDatabaseOptions } from "./mindcore-state-db.js";
import type { MindCoreIdUserProfiles } from "./user-profile-mindcore-id.types.js";

export {
  ensureCanonicalUserProfileForMindCoreIdIdentity,
  linkCanonicalMindCoreIdUserProfile,
  unlinkCanonicalMindCoreIdUserProfile,
} from "./user-profile-writes.js";

/** Personal, unmerged profiles without an OCID identity; selection never grants access. */
export async function readMindCoreIdInviteProfiles(
  options: Pick<MindCoreStateDatabaseOptions, "path" | "env"> = {},
): Promise<Array<{ id: string; displayName: string | null }>> {
  const reply = await executeExistingMindCoreStateRead(
    options,
    { type: "userProfiles.openClawId.inviteCandidates", input: {} },
    { current: true },
  );
  return reply?.profiles ?? [];
}

/** Reads display metadata and canonical references only; callers retain all access decisions. */
export async function readMindCoreIdUserProfiles(
  accountIds: readonly string[],
  options: Pick<MindCoreStateDatabaseOptions, "path" | "env"> = {},
): Promise<MindCoreIdUserProfiles> {
  if (!accountIds.length) {
    return {};
  }
  const reply = await executeExistingMindCoreStateRead(
    options,
    { type: "userProfiles.openClawId.read", input: { accountIds: [...accountIds] } },
    { current: true },
  );
  return reply?.profiles ?? {};
}

/** The profile an OCID account is linked to, or null; attribution only, never access. */
export async function readMindCoreIdLinkedProfile(
  accountId: string,
  options: Pick<MindCoreStateDatabaseOptions, "path" | "env"> = {},
): Promise<{ profileId: string; updatedAt: number } | null> {
  const reply = await executeExistingMindCoreStateRead(
    options,
    { type: "userProfiles.openClawId.linkedProfile", input: { accountId } },
    { current: true },
  );
  return reply?.profile ?? null;
}

/** The OCID accounts linked to a profile (several after a merge), oldest first. */
export async function readMindCoreIdLinksOfProfile(
  profileId: string,
  options: Pick<MindCoreStateDatabaseOptions, "path" | "env"> = {},
): Promise<Array<{ accountId: string; email: string | null }>> {
  const reply = await executeExistingMindCoreStateRead(
    options,
    { type: "userProfiles.openClawId.linksOf", input: { profileId } },
    { current: true },
  );
  return reply?.links ?? [];
}
