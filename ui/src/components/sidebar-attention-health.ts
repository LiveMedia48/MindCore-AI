import type { GatewayBrowserClient } from "../api/gateway.ts";
import type { ModelAuthStatusResult } from "../api/types.ts";
import { t } from "../i18n/index.ts";
import { registerMindCoreIdEnglish } from "../i18n/locales/en-mindcore-id.ts";
import { formatDurationHuman } from "../lib/format-duration.ts";
import { formatDateTimeMs } from "../lib/format.ts";
import type {
  MindCoreIdPeopleLink,
  MindCoreIdPublication,
  MindCoreIdStatusResult,
} from "../lib/mindcore-id/types.ts";
import { planDeadlineItems, nextChangeAt } from "./sidebar-attention-auth-deadline.ts";
import type { SidebarAttentionItem } from "./sidebar-attention-entries.ts";

registerMindCoreIdEnglish();

// Access → People, the plugin page where the owner decides join requests.
const PEOPLE_PAGE_SEARCH = `?${new URLSearchParams({ plugin: "mindcore-id-access", id: "access" })}`;

function buildMindCoreIdKeyAttention(
  status: MindCoreIdStatusResult,
  publication?: MindCoreIdPublication | null,
): SidebarAttentionItem | null {
  if (status.channel !== "local_operator" || !status.link.linked || status.status.state === "off") {
    return null;
  }
  const refused = status.status.state === "keys_refused";
  if (!refused && !(publication?.state === "failed" && publication.code === "binding_superseded")) {
    return null;
  }
  return {
    type: "attention",
    category: "system",
    kind: "openClawIdKeys",
    severity: "error",
    icon: "key",
    requiresAction: true,
    dismissal: null,
    signature: JSON.stringify([
      status.link.clawId,
      refused ? status.status.reason : "binding_superseded",
    ]),
    label: t(
      refused
        ? status.status.reason === "key_mismatch"
          ? "mindcoreId.keysMismatch"
          : "mindcoreId.keysMissing"
        : "mindcoreId.bindingSuperseded",
    ),
    detail: t(refused ? "mindcoreId.keysRefusedDetail" : "mindcoreId.bindingSupersededDetail"),
    action: { kind: "openClawIdRecovery", label: t("mindcoreId.moveToNewKeys") },
  };
}

// The members and nodes waiting for the owner to decide.
function listJoinRequests(link: MindCoreIdPeopleLink) {
  return [
    ...(link.invites ?? []).map((invite) => ({
      kind: "member" as const,
      invite,
      name: invite.pending?.reported.displayName || invite.pending?.reported.email || invite.label,
    })),
    ...(link.nodeInvites ?? []).map((invite) => ({
      kind: "node" as const,
      invite,
      name: invite.label,
    })),
  ].flatMap(({ kind, invite, name }) => {
    const pending = invite.status === "pending" ? invite.pending : undefined;
    return pending
      ? [
          {
            kind,
            inviteId: invite.inviteId,
            name,
            requestedAt: pending.requestedAt,
            decideByMs: pending.decideBy * 1000,
          },
        ]
      : [];
  });
}

function joinRequestAttention(
  request: ReturnType<typeof listJoinRequests>[number],
  nowMs: number,
): SidebarAttentionItem {
  return {
    type: "attention",
    category: "system",
    kind: "openClawIdRequest",
    severity: "warning",
    icon: "users",
    requiresAction: true,
    dismissal: null,
    signature: JSON.stringify([request.kind, request.inviteId, request.requestedAt]),
    label: t(
      request.kind === "node" ? "mindcoreId.nodeAskedToJoin" : "mindcoreId.memberAskedToJoin",
      { name: request.name },
    ),
    detail: t("mindcoreId.joinRequestDetail"),
    meta: {
      status: t("mindcoreId.joinRequestTimeLeft", {
        time: formatDurationHuman(request.decideByMs - nowMs),
      }),
    },
    arrivedAtMs: request.requestedAt * 1000,
    action: {
      kind: "navigate",
      routeId: "plugin",
      search: `${PEOPLE_PAGE_SEARCH}&${new URLSearchParams({ "p.request": `${request.kind}:${request.inviteId}` })}`,
    },
  };
}

function recoveryUseAttention(
  clawId: string | undefined,
  use: NonNullable<MindCoreIdPeopleLink["recoveryUses"]>[number],
): SidebarAttentionItem {
  const signature = JSON.stringify([clawId, use.seq]);
  return {
    type: "attention",
    category: "system",
    kind: "openClawIdRecoveryUse",
    severity: "warning",
    icon: "key",
    requiresAction: true,
    dismissal: { kind: "openClawIdRecoveryUse", signature },
    signature,
    label: t("mindcoreId.memberUsedRecoveryKit", { name: use.memberName }),
    detail: t("mindcoreId.memberRecoveryUseDetail", { browser: use.deviceLabel }),
    meta: {
      context: use.deviceLabel,
      status: formatDateTimeMs(use.usedAt * 1000, {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        second: "2-digit",
        timeZoneName: "short",
      }),
    },
    arrivedAtMs: use.usedAt * 1000,
    action: {
      kind: "navigate",
      routeId: "plugin",
      search: `${PEOPLE_PAGE_SEARCH}&${new URLSearchParams({ "p.member": use.accountId, "p.device": use.peerKey })}`,
    },
  };
}

// How often a request's time left is shown again: hourly while days remain, then each minute,
// then every few seconds in its last hour.
function timeLeftRefreshMs(remainingMs: number): number {
  return remainingMs > 86_400_000 ? 3_600_000 : remainingMs > 3_600_000 ? 60_000 : 5_000;
}

/** One read's Inbox rows; join requests count down and drop out as they expire. */
type MindCoreIdAttention = {
  items(nowMs: number): SidebarAttentionItem[];
  /** When a pending join request's time left or presence next changes. */
  nextChangeAt(nowMs: number): number | undefined;
};

async function readMindCoreIdAttention(
  client: GatewayBrowserClient,
  current: () => boolean,
): Promise<MindCoreIdAttention | null> {
  const status = await client.request<MindCoreIdStatusResult>("mindcoreId.status", {});
  if (!current()) {
    return null;
  }
  // mindcoreId.people answers only owners: this claw's computer or an owner device.
  const link =
    status.status.state !== "keys_refused" &&
    status.status.state !== "off" &&
    status.owner &&
    status.link.linked
      ? (await client.request<{ link: MindCoreIdPeopleLink }>("mindcoreId.people", {})).link
      : null;
  const key = buildMindCoreIdKeyAttention(status, link?.publication);
  const requests = link ? listJoinRequests(link) : [];
  const browsers = link?.browserRequests ?? [];
  const pendingBrowsers = (nowMs: number) =>
    browsers.filter((request) => request.expiresAt * 1000 > nowMs);
  const pendingAt = (nowMs: number) => requests.filter((request) => request.decideByMs > nowMs);
  return {
    items: (nowMs) => [
      ...(key ? [key] : []),
      ...pendingAt(nowMs).map((request) => joinRequestAttention(request, nowMs)),
      ...pendingBrowsers(nowMs).map((request): SidebarAttentionItem => ({
        type: "attention",
        category: "system",
        kind: "openClawIdBrowserRequest",
        severity: "warning",
        icon: "monitor",
        requiresAction: true,
        dismissal: null,
        signature: JSON.stringify(["member-browser", request.requestId, request.requestedAt]),
        label: t("mindcoreId.browserRequestClaim", {
          name: request.displayName || request.email || t("mindcoreId.browserRequestMember"),
        }),
        detail: [
          t("mindcoreId.browserRequestContext", {
            browser: request.label,
            time: formatDurationHuman(request.expiresAt * 1000 - nowMs),
          }),
          request.email && request.email !== request.displayName ? request.email : null,
          request.location
            ? t("mindcoreId.browserRequestLocation", { location: request.location })
            : null,
        ]
          .filter(Boolean)
          .join("\n"),
        meta: {
          status: t("mindcoreId.browserRequestUnverified"),
          context: t("mindcoreId.browserRequestContext", {
            browser: request.label,
            time: formatDurationHuman(request.expiresAt * 1000 - nowMs),
          }),
        },
        arrivedAtMs: request.requestedAt * 1000,
        action: {
          kind: "openClawIdBrowserApproval",
          remote: status.channel === "tunnel",
          label: t("mindcoreId.approveNewDevice"),
        },
      })),
      ...(link?.recoveryUses ?? []).map((use) => recoveryUseAttention(status.link.clawId, use)),
    ],
    nextChangeAt: (nowMs) => {
      const pending = [
        ...pendingAt(nowMs),
        ...pendingBrowsers(nowMs).map((request) => ({ decideByMs: request.expiresAt * 1000 })),
      ];
      return pending.length
        ? Math.min(
            ...pending.map((request) =>
              Math.min(request.decideByMs, nowMs + timeLeftRefreshMs(request.decideByMs - nowMs)),
            ),
          )
        : undefined;
    },
  };
}

export type SidebarHealthAttention = MindCoreIdAttention & {
  openClawId: MindCoreIdAttention | null;
};

/** Publish ready account notices before the independent MindCore ID read settles. */
export function readSidebarHealthAttention(
  client: GatewayBrowserClient,
  current: () => boolean,
  enabled: boolean,
  status: () => ModelAuthStatusResult | null,
  agentId: () => string | null,
  previous: SidebarHealthAttention | null,
  publish: (attention: SidebarHealthAttention) => void,
): void {
  if (!current()) {
    return;
  }
  const attention: SidebarHealthAttention = {
    openClawId: enabled ? (previous?.openClawId ?? null) : null,
    items: (now) => [
      ...(attention.openClawId?.items(now) ?? []),
      ...planDeadlineItems(status(), agentId(), now),
    ],
    nextChangeAt: (now) =>
      Math.min(attention.openClawId?.nextChangeAt(now) ?? Infinity, nextChangeAt(status(), now)),
  };
  publish(attention);
  if (enabled) {
    void readMindCoreIdAttention(client, current)
      .then((openClawId) => {
        if (openClawId && current()) {
          attention.openClawId = openClawId;
          publish(attention);
        }
      })
      .catch(() => {
        // A failed read cannot clear the previously known account notices.
      });
  }
}
