import CryptoKit
import Foundation

/// Bounded Discovery response, injectable without granting test transports trust authority.
public struct MindCoreIDNodeEnrollmentHTTPResponse: Sendable {
    public let status: Int
    public let body: Data
    public init(status: Int, body: Data) {
        self.status = status
        self.body = body
    }
}

/// Implementations must honor cancellation/deadline, refuse redirects and cap response bytes.
public protocol MindCoreIDNodeEnrollmentHTTP: Sendable {
    func send(_ request: URLRequest) async throws -> MindCoreIDNodeEnrollmentHTTPResponse
}

/// Ephemeral, redirect-free URLSession transport with a one-MiB streaming response limit.
public struct MindCoreIDNodeEnrollmentURLSession: MindCoreIDNodeEnrollmentHTTP {
    public init() {}

    /// Does not use cookies, URL credentials, cache or platform credential storage.
    public func send(_ request: URLRequest) async throws -> MindCoreIDNodeEnrollmentHTTPResponse {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.httpCookieStorage = nil
        configuration.httpShouldSetCookies = false
        configuration.urlCredentialStorage = nil
        configuration.urlCache = nil
        configuration.timeoutIntervalForRequest = 15
        configuration.timeoutIntervalForResource = 15
        let session = URLSession(configuration: configuration, delegate: RedirectRefusal(), delegateQueue: nil)
        defer { session.invalidateAndCancel() }
        let (bytes, response) = try await session.bytes(for: request)
        guard let http = response as? HTTPURLResponse else { throw MindCoreIDNodeEnrollmentError.unavailable }
        guard !(300...399).contains(http.statusCode) else { throw MindCoreIDNodeEnrollmentError.redirect }
        guard response.expectedContentLength <= 1_048_576 else { throw MindCoreIDNodeEnrollmentError.responseTooLarge }
        var data = Data()
        for try await byte in bytes {
            try Task.checkCancellation()
            guard data.count < 1_048_576 else { throw MindCoreIDNodeEnrollmentError.responseTooLarge }
            data.append(byte)
        }
        return .init(status: http.statusCode, body: data)
    }

    private final class RedirectRefusal: NSObject, URLSessionTaskDelegate, Sendable {
        func urlSession(
            _ session: URLSession,
            task: URLSessionTask,
            willPerformHTTPRedirection response: HTTPURLResponse,
            newRequest request: URLRequest,
            completionHandler: @escaping @Sendable (URLRequest?) -> Void)
        {
            completionHandler(nil)
        }
    }
}

/// Accountless enrollment only: mail W's manifest and wait for verified explicit owner admission.
public struct MindCoreIDNodeEnrollmentClient: Sendable {
    private let http: any MindCoreIDNodeEnrollmentHTTP
    private let trustStore: any MindCoreIDNodeTrustStore
    private let now: @Sendable () -> Int64
    private let sleep: @Sendable (UInt64) async throws -> Void

    /// Production uses the system clock; tests may supply a deterministic clock and cancellable sleeper.
    public init(
        http: any MindCoreIDNodeEnrollmentHTTP = MindCoreIDNodeEnrollmentURLSession(),
        trustStore: any MindCoreIDNodeTrustStore,
        now: @escaping @Sendable () -> Int64 = { Int64(Date().timeIntervalSince1970) },
        sleep: @escaping @Sendable (UInt64) async throws -> Void = { try await Task.sleep(nanoseconds: $0) })
    {
        self.http = http
        self.trustStore = trustStore
        self.now = now
        self.sleep = sleep
    }

    /// Validates inputs, retries one immutable redemption, and persists verified public trust before returning.
    /// 403 remains pending (not a claim of denial). Cancellation never installs a route.
    public func enroll(
        joinLink: String,
        discoveryOrigin: String,
        identity: MindCoreIDNodeIdentity,
        description: MindCoreIDNodeEnrollmentDescription,
        onVerificationCode: @escaping @Sendable (String) async -> Void) async throws
    -> MindCoreIDNodeTrustTarget {
        let origin = try MindCoreIDNodeEnrollmentLink.discoveryOrigin(discoveryOrigin)
        // Parse inside the attempt so no outer task retains decoded invite bytes during polling.
        // A hard monotonic deadline bounds stalled I/O as well as polling, independent of clock changes.
        return try await withThrowingTaskGroup(of: MindCoreIDNodeTrustTarget.self) { group in
            group.addTask {
                try await self.run(
                    joinLink: joinLink,
                    origin: origin,
                    identity: identity,
                    description: description,
                    onVerificationCode: onVerificationCode)
            }
            group.addTask {
                try await Task.sleep(for: .seconds(3600))
                throw MindCoreIDNodeEnrollmentError.timeout
            }
            defer { group.cancelAll() }
            guard let result = try await group.next() else { throw MindCoreIDNodeEnrollmentError.unavailable }
            return result
        }
    }

    /// Reconnect after restart without a new invite or redemption. The caller restores W from the
    /// saved enrollment's dedicated Keychain item; neither the stored route nor evidence grants a dial.
    public func refresh(
        hostname: String,
        enrollment: MindCoreIDNodeSavedEnrollment,
        identity: MindCoreIDNodeIdentity) async throws -> MindCoreIDNodeTrustTarget
    {
        try Task.checkCancellation()
        guard identity.peerKey == enrollment.peerKey else { throw MindCoreIDNodeEnrollmentError.invalidIdentity }
        guard let previous = try await trustStore.load(hostname: hostname) else {
            throw MindCoreIDNodeEnrollmentError.notAdmitted
        }
        let response = try await call(
            origin: enrollment.discoveryOrigin,
            clawID: previous.clawID,
            identity: identity,
            mail: nil)
        guard (200...299).contains(response.status) else {
            throw MindCoreIDNodeEnrollmentError.discoveryRejected(response.status)
        }
        let assessment = try MindCoreIDNodeTrust.assessRefresh(
            response: response.body,
            hostname: hostname,
            discoveryOrigin: enrollment.discoveryOrigin,
            peerKey: identity.peerKey,
            previous: previous,
            now: self.now())
        return try await self.persist(assessment, hostname: hostname)
    }

    private func persist(_ assessment: MindCoreIDNodeTrustAssessment, hostname: String) async throws
    -> MindCoreIDNodeTrustTarget {
        try Task.checkCancellation()
        // Refusal is not permission to forget verified revocation/rotation evidence.
        if let observation = assessment.observation {
            try await self.trustStore.observe(hostname: hostname, state: observation)
            try Task.checkCancellation()
        }
        let target = try assessment.verdict.get()
        try await self.trustStore.commit(target)
        try Task.checkCancellation()
        return target
    }

    private func run(
        joinLink: String,
        origin: URL,
        identity: MindCoreIDNodeIdentity,
        description: MindCoreIDNodeEnrollmentDescription,
        onVerificationCode: @Sendable (String) async -> Void) async throws -> MindCoreIDNodeTrustTarget
    {
        var link = try MindCoreIDNodeEnrollmentLink(joinLink)
        try Task.checkCancellation()
        let previous = try await trustStore.load(hostname: link.hostname)
        try Task.checkCancellation()
        if let previous, previous.clawID != link.clawID || previous.rootFingerprint != link.rootFingerprint {
            throw MindCoreIDNodeEnrollmentError.rootMismatch
        }
        let redemption = try Self.redemption(link: &link, identity: identity, description: description, now: self.now())
        await onVerificationCode(Self.verificationCode(link: link, peerKey: identity.peerKey, description: description))
        let body = MindCoreIDCanonicalJSON.object([
            "to": .string("gateway"),
            "payload": .object(["kind": .string("node_redemption"), "redemption": redemption]),
        ]).encoded
        try await self.deliverRedemption(body, origin: origin, clawID: link.clawID, identity: identity)
        // Pending responses back off to 15 seconds after mail delivery succeeds.
        var delay: UInt64 = 1
        let started = self.now()
        while true {
            try Task.checkCancellation()
            guard self.now() - started < 3600 else { throw MindCoreIDNodeEnrollmentError.timeout }
            let response = try await call(origin: origin, clawID: link.clawID, identity: identity, mail: nil)
            if (200...299).contains(response.status) {
                let assessment = try MindCoreIDNodeTrust.assess(
                    response: response.body,
                    link: link,
                    discoveryOrigin: origin,
                    peerKey: identity.peerKey,
                    previous: previous,
                    now: self.now())
                return try await self.persist(assessment, hostname: link.hostname)
            }
            guard [403, 404, 429, 503].contains(response.status) else {
                throw MindCoreIDNodeEnrollmentError.discoveryRejected(response.status)
            }
            let retry = Self.retryAfter(response.body)
            let wait = max(delay, retry)
            guard wait < 3600, self.now() - started + Int64(wait) < 3600 else {
                throw MindCoreIDNodeEnrollmentError.timeout
            }
            try await self.sleep(wait * 1_000_000_000)
            delay = min(delay * 2, 15)
        }
    }

    private func deliverRedemption(
        _ body: Data,
        origin: URL,
        clawID: String,
        identity: MindCoreIDNodeIdentity) async throws
    {
        // Discovery deduplicates the signed redemption, not just W. Preserve the exact
        // bytes (including requested_at and signature) if a successful POST response is lost.
        // Only the outer request authentication is refreshed on each attempt.
        var delay: UInt64 = 1
        for attempt in 0..<5 {
            var retry: UInt64 = 0
            do {
                let response = try await call(origin: origin, clawID: clawID, identity: identity, mail: body)
                if (200...299).contains(response.status) { return }
                guard [429, 503].contains(response.status), attempt < 4 else {
                    throw MindCoreIDNodeEnrollmentError.discoveryRejected(response.status)
                }
                retry = Self.retryAfter(response.body)
            } catch let error as URLError {
                guard [
                    .timedOut,
                    .networkConnectionLost,
                    .notConnectedToInternet,
                    .cannotFindHost,
                    .cannotConnectToHost,
                    .dnsLookupFailed,
                ].contains(error.code), attempt < 4
                else { throw error }
            }
            try Task.checkCancellation()
            let wait = max(delay, retry)
            guard wait < 3600 else { throw MindCoreIDNodeEnrollmentError.timeout }
            try await self.sleep(wait * 1_000_000_000)
            delay *= 2
        }
    }

    private func call(origin: URL, clawID: String, identity: MindCoreIDNodeIdentity, mail: Data?) async throws
    -> MindCoreIDNodeEnrollmentHTTPResponse {
        let path = "/v1/claws/\(clawID)/" + (mail == nil ? "node/descriptor" : "mailbox/node")
        guard let url = URL(string: path, relativeTo: origin)?.absoluteURL else {
            throw MindCoreIDNodeEnrollmentError.invalidLink
        }
        let method = mail == nil ? "GET" : "POST"
        let body = mail ?? Data()
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15)
        request.httpMethod = method
        request.httpBody = mail
        request.setValue("application/json", forHTTPHeaderField: "content-type")
        try request.setValue(
            Self.discoverySignature(identity: identity, method: method, path: path, body: body, now: self.now()),
            forHTTPHeaderField: "mindcore-signature")
        try Task.checkCancellation()
        let result = try await http.send(request)
        try Task.checkCancellation()
        guard result.body.count <= 1_048_576 else { throw MindCoreIDNodeEnrollmentError.responseTooLarge }
        guard !(300...399).contains(result.status) else { throw MindCoreIDNodeEnrollmentError.redirect }
        return result
    }

    static func redemption(
        link: inout MindCoreIDNodeEnrollmentLink,
        identity: MindCoreIDNodeIdentity,
        description: MindCoreIDNodeEnrollmentDescription,
        now: Int64) throws -> MindCoreIDCanonicalJSON
    {
        let parts: [String: MindCoreIDCanonicalJSON] = [
            "claw_id": .string(link.clawID),
            "invite_id": .string(link.inviteID),
            "peer_key": .string(identity.peerKey),
        ]
        let proofKey = link.consumeSecret { secret in
            HKDF<SHA256>.deriveKey(
                inputKeyMaterial: SymmetricKey(data: secret),
                salt: Data("mindcore/invite/v1".utf8),
                info: Data("proof-key".utf8),
                outputByteCount: 32)
        }
        let proof = HMAC<SHA256>.authenticationCode(
            for: Data("mindcore/node-invite-proof/v1\0".utf8) +
                MindCoreIDCanonicalJSON.object(parts).encoded,
            using: proofKey)
        var fields = parts
        fields["proof"] = .string(MindCoreIDNodeIdentity.hex(proof))
        fields["description"] = description.json
        fields["requested_at"] = .integer(now)
        let body = MindCoreIDCanonicalJSON.object(fields)
        let signature = try identity.sign(Data("mindcore/NodeRedemption/v1\0".utf8) + body.encoded)
        return .object([
            "v": .integer(1),
            "type": .string("NodeRedemption"),
            "body": body,
            "signer": .string(identity.signingKey),
            "alg": .string("ed25519"),
            "sig": .string(MindCoreIDNodeIdentity.base64URL(signature)),
        ])
    }

    static func verificationCode(
        link: MindCoreIDNodeEnrollmentLink,
        peerKey: String,
        description: MindCoreIDNodeEnrollmentDescription) -> String
    {
        let parts = MindCoreIDCanonicalJSON.object([
            "claw_id": .string(link.clawID),
            "invite_id": .string(link.inviteID),
            "peer_key": .string(peerKey),
            "description": description.json,
        ])
        let digest = SHA256.hash(data: Data("mindcore/node-verification-code/v1\0".utf8) + parts.encoded)
        let number = digest.prefix(4).reduce(UInt32(0)) { ($0 << 8) | UInt32($1) }
        return String(format: "%06u", number % 1_000_000)
    }

    static func discoverySignature(
        identity: MindCoreIDNodeIdentity,
        method: String,
        path: String,
        body: Data,
        now: Int64) throws -> String
    {
        let parts = MindCoreIDCanonicalJSON.object([
            "body_sha256": .string(MindCoreIDNodeIdentity.hex(SHA256.hash(data: body))),
            "method": .string(method.uppercased()),
            "path": .string(path),
            "ts": .integer(now),
        ])
        let signature = try identity.sign(Data("mindcore/discovery-request/v1\0".utf8) + parts.encoded)
        return "keyid=\(identity.signingKey),ts=\(now),sig=\(MindCoreIDNodeIdentity.base64URL(signature))"
    }

    private static func retryAfter(_ data: Data) -> UInt64 {
        // Error hints are not signed protocol bodies; permit fractional seconds but round up.
        // Decode only the numeric hint and never surface the remote message.
        struct Failure: Decodable {
            struct Details: Decodable { let retry_after: Double? }
            let error: Details
        }
        guard let failure = try? JSONDecoder().decode(Failure.self, from: data),
              let seconds = failure.error.retry_after, seconds.isFinite, seconds > 0 else { return 0 }
        return UInt64(min(seconds.rounded(.up), 3600))
    }
}
