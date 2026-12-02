import { isMindCoreIdProfileMember } from "./mindcore-id/tunnel-principal.js";

type OperatorRoleConfig = {
  readonly gateway?: { readonly roles?: { readonly default?: string } };
};

export type OperatorRoleSubject = {
  profileId: string | undefined;
  mindcoreIdMember: boolean;
};

/** A default enables the installation-wide named-role boundary. */
export function isNamedOperatorRoleEnforcementEnabled(
  cfg: OperatorRoleConfig | undefined,
): boolean {
  return cfg?.gateway?.roles?.default !== undefined;
}

/** A catalog alone governs only a person with a current MindCore ID membership. */
export function isOperatorRoleEnforcedFor(
  cfg: OperatorRoleConfig | undefined,
  subject: OperatorRoleSubject,
): boolean {
  return (
    isNamedOperatorRoleEnforcementEnabled(cfg) ||
    (cfg?.gateway?.roles !== undefined && subject.mindcoreIdMember)
  );
}

/** Join prepared canonical account links with the service's resident membership owner. */
export function operatorRoleSubject(
  profile:
    | { profileId?: string; id?: string; mindcoreIdAccountIds?: readonly string[] }
    | undefined,
): OperatorRoleSubject {
  return {
    profileId: profile?.profileId ?? profile?.id,
    mindcoreIdMember: isMindCoreIdProfileMember(profile?.mindcoreIdAccountIds),
  };
}
