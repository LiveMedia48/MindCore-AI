import Foundation
import Security

/// The keys an app holds as an owner device: D signs, W is its owner peer key, and W_node is the
/// only key its node worker ever sees. D and W never leave the app process.
public struct MindCoreIDOwnerDeviceKeys: Sendable {
    public let device: MindCoreIDNodeIdentity
    public let peer: MindCoreIDNodeIdentity
    public let node: MindCoreIDNodeIdentity?

    public init(device: MindCoreIDNodeIdentity, peer: MindCoreIDNodeIdentity, node: MindCoreIDNodeIdentity?) {
        self.device = device
        self.peer = peer
        self.node = node
    }
}

/// Why an owner enrollment ended without admission. Never carries remote text or key material.
public enum MindCoreIDOwnerEnrollmentError: Error, Sendable, Equatable {
    /// The approving device declined or aborted.
    case denied
    /// Nobody approved in time, or the kit attempt's two minutes ran out.
    case expired
    /// Not a recovery code (format or checksum).
    case kitInvalid
    /// A valid kit for a different claw (its root is not this claw's).
    case wrongKit
    /// The sealed handoff did not open, or named another device or claw.
    case handoffInvalid
}

/// What the app pins and connects with after admission.
public struct MindCoreIDOwnerEnrolled: Sendable, Equatable {
    public let hostname: String
    public let clawID: String
    public let rootFingerprint: String
    /// The account's role in the verified snapshot when this device joined a member's account; nil
    /// for an owner device.
    public var memberRole: String?
}

/// Sign-in-first enrollment of an app (enrollment.md, "Owner device node" and "Member devices"):
/// on an owned claw, approval from an existing owner device over SAS or with the recovery kit,
/// ending with D and W listed as an owner device and W_node as its node; on a claw the account is a
/// member of, approval over SAS from another of the member's devices, ending with W listed as a
/// device of that member, with no node. Admission is verified in the claw's K_gw-signed snapshot.
public struct MindCoreIDOwnerEnrollmentClient: Sendable {
    /// The owner capabilities a kit-enrolled device requests, as a kit-enrolled browser does.
    static let ownerCapabilities = ["approve_device", "bind", "invite", "manage_members"]

    private let discovery: MindCoreIDDiscoveryAccount
    private let deviceStore: any MindCoreIDNodeTrustStore
    private let nodeStore: (any MindCoreIDNodeTrustStore)?
    private let now: @Sendable () -> Int64
    private let sleep: @Sendable (UInt64) async throws -> Void

    /// `deviceStore` keeps the pin and W's restart inputs; `nodeStore` keeps W_node's for the node route.
    public init(
        discoveryOrigin: URL,
        deviceStore: any MindCoreIDNodeTrustStore,
        nodeStore: (any MindCoreIDNodeTrustStore)?,
        http: any MindCoreIDNodeEnrollmentHTTP = MindCoreIDNodeEnrollmentURLSession(),
        now: @escaping @Sendable () -> Int64 = { Int64(Date().timeIntervalSince1970) },
        sleep: @escaping @Sendable (UInt64) async throws -> Void = { try await Task.sleep(nanoseconds: $0) })
    {
        self.discovery = .init(origin: discoveryOrigin, http: http, now: now)
        self.deviceStore = deviceStore
        self.nodeStore = nodeStore
        self.now = now
        self.sleep = sleep
    }

    /// SAS approval from an existing owner device, or from another of the member's devices when the
    /// account is a member of `claw` (`keys.node` and `node` are then nil). `onCode` shows the six
    /// digits. The person must also confirm on this Mac that they match (`confirmed`: nil while
    /// undecided, false for a mismatch) before any sealed handoff is opened: otherwise a relay playing
    /// the approver could seal its own root to a Mac nobody compared (enrollment.md step 6, "both
    /// screens").
    public func approveFromDevice(
        session: MindCoreIDDiscoverySession,
        claw: MindCoreIDDiscoveryClaw,
        keys: MindCoreIDOwnerDeviceKeys,
        label: String,
        node: MindCoreIDNodeEnrollmentDescription?,
        onCode: @escaping @Sendable (String) async -> Void,
        confirmed: @escaping @Sendable () async -> Bool?) async throws -> MindCoreIDOwnerEnrolled
    {
        try await self.discovery.bindDevice(session, device: keys.device, peer: keys.peer, label: label)
        let requestID = MindCoreIDNodeIdentity.hex(Self.random(16))
        let attempt = MindCoreIDSASNewDevice(
            start: Self.sasStart(requestID: requestID, clawID: claw.id, keys: keys, label: label, node: node),
            requestID: requestID)
        let recipient = Self.member(claw) ? "self" : "owners"
        try await self.discovery.send(
            session, device: keys.device, clawID: claw.id, to: recipient, payload: .object([
                "kind": .string("enrollment"),
                "request_id": .string(attempt.requestID),
                "step": .string("start"),
                "data": attempt.startData,
            ]))
        // The approver keeps a request for five minutes after it arrives.
        let deadline = self.now() + 330
        var cursor: String?
        var accepted: (sas: MindCoreIDSASNewDevice.Accepted, approver: String)?
        var sealed: (nonce: String, ciphertext: String)?
        while self.now() < deadline {
            if let current = accepted, let box = sealed {
                switch await confirmed() {
                case nil: break
                case false?:
                    try? await self.abort(attempt, to: current.approver, session: session, claw: claw, keys: keys)
                    throw MindCoreIDOwnerEnrollmentError.denied
                case true?:
                    guard let handoff = current.sas.open(nonce: box.nonce, ciphertext: box.ciphertext) else {
                        throw MindCoreIDOwnerEnrollmentError.handoffInvalid
                    }
                    let root = try Self.verifyHandoff(handoff, claw: claw, keys: keys)
                    return try await self.awaitAdmission(
                        session: session, claw: claw, rootFingerprint: root, keys: keys, until: self.now() + 120)
                }
            } else if let current = accepted, await confirmed() == false {
                try? await self.abort(attempt, to: current.approver, session: session, claw: claw, keys: keys)
                throw MindCoreIDOwnerEnrollmentError.denied
            }
            let (messages, next) = try await self.discovery.receive(
                session, device: keys.device, clawID: claw.id, after: cursor, wait: sealed == nil ? 10 : 1)
            cursor = next ?? cursor
            for mail in messages where mail.kind == "enrollment" && mail.requestID == attempt.requestID {
                switch mail.step ?? "" {
                case "abort": throw MindCoreIDOwnerEnrollmentError.denied
                case "accept" where accepted == nil:
                    guard let ephemeral = mail.data["eph_pub"], let approver = mail.data["device_pub"],
                          let current = try? attempt.accepted(ephemeralE: ephemeral, devicePubE: approver),
                          let approverFingerprint = try? MindCoreIDStatement.fingerprint(approver)
                    else { continue }
                    accepted = (current, approverFingerprint)
                    await onCode(current.code)
                    try await self.discovery.send(
                        session, device: keys.device, clawID: claw.id, to: approverFingerprint, payload: .object([
                            "kind": .string("enrollment"),
                            "request_id": .string(attempt.requestID),
                            "step": .string("key"),
                            "data": .object(["eph_pub": .string(attempt.ephemeralPublicHex)]),
                        ]))
                case "sealed" where accepted != nil && sealed == nil:
                    guard let nonce = mail.data["nonce"], let ciphertext = mail.data["ciphertext"] else { continue }
                    sealed = (nonce, ciphertext)
                default: continue
                }
            }
        }
        throw MindCoreIDOwnerEnrollmentError.expired
    }

    private func abort(
        _ attempt: MindCoreIDSASNewDevice,
        to approver: String,
        session: MindCoreIDDiscoverySession,
        claw: MindCoreIDDiscoveryClaw,
        keys: MindCoreIDOwnerDeviceKeys) async throws
    {
        try await self.discovery.send(
            session, device: keys.device, clawID: claw.id, to: approver, payload: .object([
                "kind": .string("enrollment"),
                "request_id": .string(attempt.requestID),
                "step": .string("abort"),
                "data": .object(["reason": .string("sas_mismatch")]),
            ]))
    }

    /// Recovery-kit enrollment (enrollment.md, "Kit enrollment"). R is derived here, signs this
    /// device's certificate and `add_owner_device` (and their re-sign after a `seq_conflict`
    /// notice), and is dropped when this call returns: admitted, refused, cancelled or after two
    /// minutes. R is never stored, logged or sent; only R-signed statements leave the process.
    public func approveWithRecoveryKit(
        _ kitText: String,
        session: MindCoreIDDiscoverySession,
        claw: MindCoreIDDiscoveryClaw,
        keys: MindCoreIDOwnerDeviceKeys,
        label: String,
        node: MindCoreIDNodeEnrollmentDescription?) async throws -> MindCoreIDOwnerEnrolled
    {
        let root: MindCoreIDNodeIdentity
        do { root = try MindCoreIDRecoveryKit.root(kitText) } catch { throw MindCoreIDOwnerEnrollmentError.kitInvalid }
        let rootFingerprint = try MindCoreIDStatement.fingerprint(root.signingKey)
        let deadline = self.now() + 120
        var seq: Int64
        do {
            seq = try await self.snapshotSequence(session: session, claw: claw, rootFingerprint: rootFingerprint)
        } catch MindCoreIDNodeEnrollmentError.rootMismatch {
            throw MindCoreIDOwnerEnrollmentError.wrongKit
        }
        try await self.discovery.bindDevice(session, device: keys.device, peer: keys.peer, label: label)
        guard self.now() < deadline else { throw MindCoreIDOwnerEnrollmentError.expired }
        let cert = try MindCoreIDStatement.sign(
            "OwnerDeviceCert",
            body: .object([
                "device_pub": .string(keys.device.signingKey),
                "peer_keys": .array([.string(keys.peer.peerKey)]),
                "label": .string(label),
                "scope": .string("owner"),
                "caps": .array(Self.ownerCapabilities.map { .string($0) }),
                "issued_at": .integer(self.now()),
                "expires_at": .null,
                "root_epoch": .integer(1),
            ]),
            signer: root)
        let ownFingerprint = try MindCoreIDStatement.fingerprint(keys.device.signingKey)
        try await self.sendRootChange(
            cert: cert,
            seq: seq + 1,
            root: root,
            target: (session, claw),
            keys: keys,
            label: label,
            node: node)
        var signedSeq = seq + 1
        var retries = 0
        var pendingRef: Int64?
        var cursor: String?
        var seen = Set<String>()
        while self.now() < deadline {
            if let enrolled = try await self.admitted(
                session: session,
                claw: claw,
                rootFingerprint: rootFingerprint,
                keys: keys)
            {
                return enrolled
            }
            let (messages, next) = try await self.discovery.receive(
                session, device: keys.device, clawID: claw.id, after: cursor, wait: pendingRef == nil ? 5 : 1)
            cursor = next ?? cursor
            for mail in messages where seen.insert(mail.id).inserted {
                guard mail.kind == "notice", mail.event == "seq_conflict", mail.to == ownFingerprint,
                      let text = mail.ref, MindCoreIDNodeEnrollmentLink.matches(text, "^(0|[1-9][0-9]{0,14})$"),
                      let ref = Int64(text), ref >= signedSeq else { continue }
                pendingRef = max(pendingRef ?? ref, ref)
            }
            // Re-sign at Discovery's verified snapshot seq + 1 once it has caught up with the notice.
            guard let ref = pendingRef else { continue }
            guard retries < 3 else { throw MindCoreIDOwnerEnrollmentError.expired }
            seq = try await self.snapshotSequence(session: session, claw: claw, rootFingerprint: rootFingerprint)
            guard seq >= ref else { continue }
            // The two-minute bound holds across the awaits above: never sign with R after it.
            guard self.now() < deadline else { throw MindCoreIDOwnerEnrollmentError.expired }
            try await self.sendRootChange(
                cert: cert,
                seq: seq + 1,
                root: root,
                target: (session, claw),
                keys: keys,
                label: label,
                node: node)
            signedSeq = seq + 1
            retries += 1
            pendingRef = nil
        }
        throw MindCoreIDOwnerEnrollmentError.expired
    }

    private func sendRootChange(
        cert: MindCoreIDCanonicalJSON,
        seq: Int64,
        root: MindCoreIDNodeIdentity,
        target: (session: MindCoreIDDiscoverySession, claw: MindCoreIDDiscoveryClaw),
        keys: MindCoreIDOwnerDeviceKeys,
        label: String,
        node: MindCoreIDNodeEnrollmentDescription?) async throws
    {
        let (session, claw) = target
        let change = try MindCoreIDStatement.sign(
            "MembershipChange",
            body: Self.addOwnerDevice(
                clawID: claw.id,
                seq: seq,
                cert: cert,
                nodeKey: keys.node,
                label: label,
                node: node,
                issuedAt: self.now()),
            signer: root)
        try await self.discovery.send(
            session, device: keys.device, clawID: claw.id, to: "gateway", payload: .object([
                "kind": .string("root_statement"),
                "statements": .array([change]),
            ]))
    }

    static func addOwnerDevice(
        clawID: String,
        seq: Int64,
        cert: MindCoreIDCanonicalJSON,
        nodeKey: MindCoreIDNodeIdentity?,
        label: String,
        node: MindCoreIDNodeEnrollmentDescription?,
        issuedAt: Int64) -> MindCoreIDCanonicalJSON
    {
        var target: [String: MindCoreIDCanonicalJSON] = ["op": .string("add_owner_device"), "cert": cert]
        if let nodeKey, let node {
            target["node"] = .object([
                "peer_key": .string(nodeKey.peerKey),
                "label": .string(label),
                "description": node.json,
            ])
        }
        return .object([
            "claw_id": .string(clawID),
            "seq": .integer(seq),
            "target": .object(target),
            "issued_at": .integer(issuedAt),
        ])
    }

    static func sasStart(
        requestID: String,
        clawID: String,
        keys: MindCoreIDOwnerDeviceKeys,
        label: String,
        node: MindCoreIDNodeEnrollmentDescription?) -> MindCoreIDCanonicalJSON
    {
        var fields: [String: MindCoreIDCanonicalJSON] = [
            "request_id": .string(requestID),
            "claw_id": .string(clawID),
            "device_pub": .string(keys.device.signingKey),
            "peer_key": .string(keys.peer.peerKey),
            "label": .string(label),
        ]
        if let nodeKey = keys.node, let node {
            fields["node"] = .object(["peer_key": .string(nodeKey.peerKey), "description": node.json])
        }
        return .object(fields)
    }

    /// A member's devices approve each other with `add_member_device`; owners certify owner devices.
    static func member(_ claw: MindCoreIDDiscoveryClaw) -> Bool {
        claw.relationship == "member"
    }

    /// The handoff's binding verifies under the root it names, for this claw and hostname. An owner
    /// handoff's certificate is for this device's D and W; a member handoff carries none. Returns
    /// fp(R), the pin.
    static func verifyHandoff(
        _ handoff: MindCoreIDCanonicalJSON,
        claw: MindCoreIDDiscoveryClaw,
        keys: MindCoreIDOwnerDeviceKeys) throws -> String
    {
        do {
            let fields = try handoff.fields(["root_pub", "binding", "cert"])
            let root = try fields["root_pub"]!.text()
            let binding = try MindCoreIDNodeTrust.envelope(fields["binding"]!, type: "ServerBinding", signer: root)
                .fields(["claw_id", "hostname", "k_srv", "k_gw", "binding_seq", "root_epoch", "issued_at"])
            guard try binding["claw_id"]!.text() == claw.id, try binding["hostname"]!.text() == claw.hostname
            else { throw MindCoreIDOwnerEnrollmentError.handoffInvalid }
            if Self.member(claw) {
                guard fields["cert"] == .null else { throw MindCoreIDOwnerEnrollmentError.handoffInvalid }
                return try MindCoreIDStatement.fingerprint(root)
            }
            let cert = try fields["cert"]!.fields(["v", "type", "body", "signer", "alg", "sig"])["body"]!
                .fields(["device_pub", "peer_keys", "label", "scope", "caps", "issued_at", "expires_at", "root_epoch"])
            guard try cert["device_pub"]!.text() == keys.device.signingKey,
                  try cert["peer_keys"]!.list() == [.string(keys.peer.peerKey)]
            else { throw MindCoreIDOwnerEnrollmentError.handoffInvalid }
            return try MindCoreIDStatement.fingerprint(root)
        } catch is MindCoreIDNodeEnrollmentError {
            throw MindCoreIDOwnerEnrollmentError.handoffInvalid
        }
    }

    private func snapshotSequence(
        session: MindCoreIDDiscoverySession,
        claw: MindCoreIDDiscoveryClaw,
        rootFingerprint: String) async throws -> Int64
    {
        let response = try await self.discovery.descriptorAndSnapshot(session, clawID: claw.id)
        return try await MindCoreIDNodeTrust.verifiedSnapshotSequence(
            response: response,
            hostname: claw.hostname,
            clawID: claw.id,
            rootFingerprint: rootFingerprint,
            discoveryOrigin: self.discovery.origin,
            previous: self.deviceStore.load(hostname: claw.hostname),
            now: self.now())
    }

    /// Waits until the claw's snapshot lists W as an owner or member peer key (Discovery may lag the Gateway).
    private func awaitAdmission(
        session: MindCoreIDDiscoverySession,
        claw: MindCoreIDDiscoveryClaw,
        rootFingerprint: String,
        keys: MindCoreIDOwnerDeviceKeys,
        until deadline: Int64) async throws -> MindCoreIDOwnerEnrolled
    {
        while self.now() < deadline {
            if let enrolled = try await self.admitted(
                session: session,
                claw: claw,
                rootFingerprint: rootFingerprint,
                keys: keys)
            {
                return enrolled
            }
            try await self.sleep(3_000_000_000)
        }
        throw MindCoreIDOwnerEnrollmentError.expired
    }

    /// Verifies and persists W's (and W_node's) admission; nil while the snapshot does not list W yet.
    private func admitted(
        session: MindCoreIDDiscoverySession,
        claw: MindCoreIDDiscoveryClaw,
        rootFingerprint: String,
        keys: MindCoreIDOwnerDeviceKeys) async throws -> MindCoreIDOwnerEnrolled?
    {
        let response = try await self.discovery.descriptorAndSnapshot(session, clawID: claw.id)
        let device = try await MindCoreIDNodeTrust.assessDevice(
            response: response,
            hostname: claw.hostname,
            pin: (claw.id, rootFingerprint),
            discoveryOrigin: self.discovery.origin,
            listed: (keys.peer.peerKey, Self.member(claw) ? .member : .owner),
            previous: self.deviceStore.load(hostname: claw.hostname),
            now: self.now())
        if let observation = device.observation {
            try await self.deviceStore.observe(hostname: claw.hostname, state: observation)
        }
        switch device.verdict {
        case .failure(.notAdmitted), .failure(.staleSnapshot): return nil
        case let .failure(error): throw error
        case let .success(target):
            if let nodeStore, let node = keys.node {
                let nodeTarget = try MindCoreIDNodeTrust.assessDevice(
                    response: response,
                    hostname: claw.hostname,
                    pin: (claw.id, rootFingerprint),
                    discoveryOrigin: self.discovery.origin,
                    listed: (node.peerKey, .node),
                    previous: target.state,
                    now: self.now())
                guard case let .success(listed) = nodeTarget.verdict else { return nil }
                try await nodeStore.commit(listed)
            }
            let role = try Self.member(claw)
                ? MindCoreIDMemberJoinClient.role(of: keys.peer.peerKey, in: response) : nil
            try await self.deviceStore.commit(target)
            return .init(
                hostname: claw.hostname, clawID: claw.id, rootFingerprint: rootFingerprint, memberRole: role)
        }
    }

    private static func random(_ count: Int) -> Data {
        var bytes = Data(count: count)
        _ = bytes.withUnsafeMutableBytes { SecRandomCopyBytes(kSecRandomDefault, count, $0.baseAddress!) }
        return bytes
    }
}
