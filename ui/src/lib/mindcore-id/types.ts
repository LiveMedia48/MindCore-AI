// Response shapes of the MindCore ID Gateway methods (mindcoreId.*) the Control UI reads.
import type {
  MemberDeviceApprover,
  MemberRole,
  SignedStatement,
} from "../../../../packages/mindcore-id-protocol/src/index.ts";
import type { MindCoreIdLinkPreparation } from "./link.ts";

export type MindCoreIdPublication =
  | { state: "published"; ownerAccountId: string | null; snapshotSeq: number }
  | { state: "needs_enrollment_code" }
  | { state: "failed"; code: string; message: string; retryable?: boolean; retryAt?: number };

/** The parts of `mindcoreId.status` the account menu needs. */
export type MindCoreIdStatusResult = {
  status: {
    state: "off" | "unconfigured" | "on" | "keys_refused" | "failed";
    /** The tunnel child while on; `relayOnline` once its outbound relay connection is up. */
    tunnel?: { state: string; relayOnline?: boolean };
    /** While `keys_refused`: which bound key no file on this computer holds, and why. */
    key?: "endpoint" | "gateway";
    reason?: "keys_missing" | "key_mismatch";
  };
  /** The same public summary for every client; owner data is in `mindcoreId.people`. */
  link: {
    linked: boolean;
    clawId?: string;
    hostname?: string;
    rootPub?: string;
  };
  /** How this browser reaches the Gateway: direct loopback, the MindCore ID tunnel, or neither. */
  channel: "local_operator" | "tunnel" | null;
  /**
   * Whether this connection may turn on remote access: the loopback operator, an admin with
   * a verified personal identity, or neither.
   */
  remoteAccessSetup: "local" | "personal_admin" | null;
  /** The publication at Discovery, for a personal admin who is not an owner. */
  publication?: MindCoreIdPublication;
  /**
   * How this connection signs in with MindCore ID: the loopback popup, the device grant
   * (a verified personal sign-in such as Tailscale), or not at all.
   */
  accountSignIn: "popup" | "device" | null;
  /** Whether `mindcoreId.people` answers this client (loopback operator or an owner device). */
  owner?: boolean;
  /** Active owner devices, returned only to an owner. */
  ownerDeviceCount?: number;
  /** Identity verified by the Gateway for this connection. */
  connection?: MindCoreIdConnection;
  services: {
    issuerUrl: string | null;
    discoveryUrl: string | null;
    loaderDomain: string | null;
    /** The Control UI's sign-in client; absent means sign-in is not configured. */
    clientId?: string | null;
  };
};

/**
 * Who this connection is (`mindcoreId.status` connection): the direct-loopback
 * operator, over the tunnel an owner device or a member, or none of these.
 */
type MindCoreIdConnection =
  | { kind: "local"; accountEmail?: string | null; accountName?: string | null }
  | { kind: "none" }
  | {
      kind: "owner";
      deviceLabel: string | null;
      ownerAccountId: string | null;
      accountEmail?: string | null;
      accountName?: string | null;
    }
  | {
      kind: "member";
      role: MemberRole;
      accountId: string;
      email: string | null;
      displayName: string | null;
      invitedBy?: { name: string | null; email: string | null } | null;
    };

/** Owner-only link state (`mindcoreId.people` result `link`). */
export type MindCoreIdPeopleLink = MindCoreIdStatusResult["link"] & {
  seq?: number;
  /** Current member-device admission provenance, returned only to an owner. */
  members?: Array<{
    accountId: string;
    displayName: string | null;
    email: string | null;
    devices?: Array<{ peerKey: string; approvedBy: MemberDeviceApprover | null }>;
  }>;
  /** Accepted member recovery-kit uses, retained after member or browser removal. */
  recoveryUses?: MindCoreIdRecoveryUse[];
  /** Active owner devices only; removed and expired ones are not listed. */
  ownerDevices?: MindCoreIdOwnerDevice[];
  /** The last publication to Discovery, while one was attempted. */
  publication?: MindCoreIdPublication;
  /** Member invites; a redeemed one waits for the owner as `pending`. */
  invites?: MindCoreIdPendingInvite<{
    reported: { email: string | null; displayName: string | null };
  }>[];
  /** Node invites; a redeemed one waits for the owner as `pending`. */
  nodeInvites?: MindCoreIdPendingInvite[];
  /** Display-only current-member browser requests; admission still requires SAS. */
  browserRequests?: {
    requestId: string;
    accountId: string;
    displayName: string | null;
    email: string | null;
    label: string;
    location: string | null;
    requestedAt: number;
    expiresAt: number;
  }[];
};

export type MindCoreIdRecoveryUse = {
  seq: number;
  accountId: string;
  memberName: string;
  deviceLabel: string;
  peerKey: string;
  peerFp: string;
  /** Gateway-observed admission time, Unix seconds. */
  usedAt: number;
};

/** The parts of a listed invite the Inbox needs; times are unix seconds. */
type MindCoreIdPendingInvite<Pending = unknown> = {
  inviteId: string;
  label: string;
  status: "open" | "pending" | "approved" | "denied" | "expired";
  pending?: Pending & { requestedAt: number; decideBy: number };
};

/** An active owner device as `mindcoreId.people` lists it. */
export type MindCoreIdOwnerDevice = {
  devicePub: string;
  /** Fingerprint of the device key D. */
  deviceFp: string;
  label: string;
  peerKeys: string[];
  /** Who approved it: "root" (the recovery kit) or the approving device's fingerprint. */
  approvedBy: string;
  /** The node key bound to this device's approval, if it also runs tools for the claw. */
  nodePeerKey?: string;
  /** When the claw last admitted it (or added it), unix seconds. */
  lastSeen: number;
  /** Its OwnerDeviceCert: public and signed. */
  cert: SignedStatement<"OwnerDeviceCert">;
};

/** The signed-in MindCore ID account the Control UI holds (`mindcoreId.authority` account_complete). */
export type MindCoreIdSignedIn = {
  sub: string;
  email: string | null;
  name: string | null;
  /** ID token expiry, seconds since the epoch. */
  exp: number;
  idToken: string;
};

export type { MindCoreIdLinkPreparation };
