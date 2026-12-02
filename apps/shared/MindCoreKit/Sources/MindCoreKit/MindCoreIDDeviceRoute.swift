import Foundation

/// Why an owner or member device cannot re-verify its claw before a dial.
public enum MindCoreIDDeviceRouteError: Error, Sendable, Equatable {
    /// No node key is listed and the Discovery session has ended: sign in again.
    case signInRequired
    /// Local trust data is unavailable; this is not evidence of remote removal.
    case trustUnavailable
}

/// Re-verifies an owner or member device's claw before each dial, pinned to the root it enrolled
/// with. The descriptor and snapshot come from the device's node key (accountless node auth)
/// while a node is listed, else from the person's Discovery session.
public enum MindCoreIDDeviceRoute {
    public static func refresh(
        hostname: String,
        discoveryOrigin: URL,
        peer: MindCoreIDNodeIdentity,
        admission: MindCoreIDAdmission,
        node: MindCoreIDNodeIdentity?,
        session: MindCoreIDDiscoverySession?,
        store: any MindCoreIDNodeTrustStore,
        http: any MindCoreIDNodeEnrollmentHTTP = MindCoreIDNodeEnrollmentURLSession(),
        now: @escaping @Sendable () -> Int64 = { Int64(Date().timeIntervalSince1970) }) async throws
        -> MindCoreIDNodeTrustTarget
    {
        guard let previous = try await store.load(hostname: hostname) else {
            throw MindCoreIDDeviceRouteError.trustUnavailable
        }
        var response: Data?
        if let node {
            let path = "/v1/claws/\(previous.clawID)/node/descriptor"
            if let url = URL(string: path, relativeTo: discoveryOrigin)?.absoluteURL {
                var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15)
                request.httpMethod = "GET"
                try request.setValue(
                    MindCoreIDNodeEnrollmentClient.discoverySignature(
                        identity: node, method: "GET", path: path, body: Data(), now: now()),
                    forHTTPHeaderField: "mindcore-signature")
                let result = try await http.send(request)
                if (200...299).contains(result.status) { response = result.body }
            }
        }
        if response == nil {
            guard let session, session.expiresAt > now() + 60 else { throw MindCoreIDDeviceRouteError.signInRequired }
            do {
                response = try await MindCoreIDDiscoveryAccount(origin: discoveryOrigin, http: http, now: now)
                    .descriptorAndSnapshot(session, clawID: previous.clawID)
            } catch MindCoreIDNodeEnrollmentError.discoveryRejected(404) where admission == .member {
                // Discovery hides a claw from an account that no longer belongs to it: removing a
                // member's last device removes the member.
                throw MindCoreIDNodeEnrollmentError.notAdmitted
            }
        }
        try Task.checkCancellation()
        let assessment = try MindCoreIDNodeTrust.assessDevice(
            response: response!,
            hostname: hostname,
            pin: (previous.clawID, previous.rootFingerprint),
            discoveryOrigin: discoveryOrigin,
            listed: (peer.peerKey, admission),
            previous: previous,
            now: now())
        if let observation = assessment.observation {
            try await store.observe(hostname: hostname, state: observation)
        }
        let target = try assessment.verdict.get()
        try await store.commit(target)
        return target
    }
}
