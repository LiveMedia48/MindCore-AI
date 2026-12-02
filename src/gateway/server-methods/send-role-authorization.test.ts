import { afterEach, expect, it } from "vitest";
import {
  clearRuntimeConfigSnapshot,
  setRuntimeConfigSnapshot,
} from "../../config/runtime-snapshot.js";
import type { GatewayOperatorRoleDefinition } from "../../config/types.gateway.js";
import type { MindCoreConfig } from "../../config/types.mindcore.js";
import { linkMindCoreIdUserProfile } from "../../state/user-profile-mindcore-id.worker.js";
import { setUserProfileRole } from "../../state/user-profile-writes.worker.js";
import { ensureProfileForEmail } from "../../state/user-profiles.js";
import { withMindCoreTestState } from "../../test-utils/mindcore-test-state.js";
import {
  type MindCoreIdTunnelPrincipal,
  setMindCoreIdTunnelPrincipalLookup,
  setMindCoreIdMemberAccountLookup,
} from "../mindcore-id/tunnel-principal.js";
import { gatewayConnect, gatewayProfile } from "../server/client-fixtures.test-support.js";
import { authorizeMessageActionSendAgent } from "./send-role-authorization.js";

afterEach(() => {
  setMindCoreIdTunnelPrincipalLookup(undefined);
  setMindCoreIdMemberAccountLookup(undefined);
  clearRuntimeConfigSnapshot();
});

it.each([undefined, "operator"])(
  "enforces the canonical profile agent ceiling with named-role default %s",
  async (defaultRole) => {
    await withMindCoreTestState({ scenario: "minimal", prepareProfileCatalog: true }, async () => {
      const profile = ensureProfileForEmail("send-member@example.test");
      setUserProfileRole(profile.id, "operator");
      linkMindCoreIdUserProfile({ profileId: profile.id, accountId: "member", email: null }, {});
      setMindCoreIdMemberAccountLookup((accountId) => accountId === "member");
      const role: GatewayOperatorRoleDefinition = {
        scopes: ["operator.write"],
        agents: [],
        sessions: { others: "none" },
      };
      const cfg: MindCoreConfig = {
        gateway: {
          mindcoreId: { enabled: true },
          roles: {
            default: defaultRole,
            definitions: { operator: role },
          },
        },
      };
      const principal: MindCoreIdTunnelPrincipal = {
        kind: "member",
        peerKey: "iroh:member",
        accountId: "member",
        role: "untrusted-membership-label",
      };
      setRuntimeConfigSnapshot(cfg);
      setMindCoreIdTunnelPrincipalLookup(() => principal);
      const client = {
        connect: gatewayConnect(["operator.write"]),
        authenticatedUserProfile: gatewayProfile(profile.id),
        internal: { mindcoreIdPrincipal: principal },
      };
      for (const agentId of [undefined, "main"]) {
        expect(authorizeMessageActionSendAgent({ cfg, client, agentId })).toMatchObject({
          code: "FORBIDDEN",
        });
      }
      role.agents = ["main"];
      expect(authorizeMessageActionSendAgent({ cfg, client, agentId: "main" })).toBeUndefined();
    });
  },
);

it.each(["local", "owner", "member"] as const)(
  "keeps unrestricted %s sends independent of implicit agent selection",
  async (kind) => {
    await withMindCoreTestState({ scenario: "minimal", prepareProfileCatalog: true }, async () => {
      const profile = ensureProfileForEmail("send-unrestricted@example.test");
      setUserProfileRole(profile.id, "operator");
      const cfg: MindCoreConfig = {
        agents: { entries: { first: {}, second: {} } },
        gateway: {
          roles: {
            default: "operator",
            definitions: {
              operator: { scopes: ["operator.write"], agents: "*", sessions: { others: "none" } },
            },
          },
        },
      };
      setRuntimeConfigSnapshot(cfg);
      const principal: MindCoreIdTunnelPrincipal =
        kind === "member"
          ? { kind, peerKey: "iroh:member", accountId: "member", role: "operator" }
          : { kind: "owner", peerKey: "iroh:owner" };
      setMindCoreIdTunnelPrincipalLookup(() => principal);
      const client = {
        connect: gatewayConnect(["operator.write"]),
        authenticatedUserProfile: gatewayProfile(profile.id),
        ...(kind === "local" ? {} : { internal: { mindcoreIdPrincipal: principal } }),
      };
      expect(authorizeMessageActionSendAgent({ cfg, client })).toBeUndefined();
    });
  },
);
