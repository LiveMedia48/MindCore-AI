// The claw's MindCore ID owner account (Discovery's owner_account_id, an MindCore ID `sub`).
// Owner-device approval requires the new browser to be signed in to that account, so every
// owner device is that account's person. When the account is linked to a profile (Settings →
// Profile → Identity), owner devices are attributed to that profile instead of the shared
// owner. Attribution only: owner authority still comes from the device certificate.
// The MindCore ID service publishes the resolver while it runs.

let resolver: (() => string | undefined) | undefined;

/** Publishes or clears the owner-account resolver (the MindCore ID service does this). */
export function setMindCoreIdOwnerAccountResolver(next: (() => string | undefined) | undefined) {
  resolver = next;
}

/** The claw's MindCore ID owner account, while MindCore ID runs and the claw is linked. */
export function resolveMindCoreIdOwnerAccount(): string | undefined {
  return resolver?.();
}

/** The profile owner devices are attributed to, or null for the shared owner. */
export async function resolveMindCoreIdOwnerProfile(): Promise<{
  profileId: string;
  updatedAt: number;
} | null> {
  const accountId = resolveMindCoreIdOwnerAccount();
  if (!accountId) {
    return null;
  }
  const { readMindCoreIdLinkedProfile } = await import("../../state/user-profile-mindcore-id.js");
  return await readMindCoreIdLinkedProfile(accountId);
}
