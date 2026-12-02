import Foundation
import MindCoreKit
import Synchronization

/// Restart inputs select the existing enrollment and identity, never grant a dial.
struct MacNodeMindCoreIDTarget: Sendable {
    let hostname: String
    let enrollmentID: UUID
    let databaseURL: URL
    let identityStore: any MindCoreIDNodeIdentityStore
}

/// Synchronous guard shared with SQLite while the coordinator retires a route.
final class MacNodeMindCoreIDRouteAuthority: Sendable {
    private let current = Mutex(true)

    func revoke() {
        self.current.withLock { $0 = false }
    }

    func check() throws {
        try Task.checkCancellation()
        guard self.current.withLock({ $0 }) else { throw CancellationError() }
    }
}

/// Resources for one node route. The node coordinator owns their lifetime; operator
/// connections never receive this session or the node's identity.
final class MacNodeMindCoreIDTransport: Sendable {
    let logicalOrigin: URL
    let clawID: String
    let sessionBox: WebSocketSessionBox
    let workerGatewayURL: String
    private let tunnel: MindCoreIDNodeTunnel
    private let bridge: MacNodeMindCoreIDBridge
    private let trustStore: MindCoreIDNodeNativeTrustStore

    private init(
        logicalOrigin: URL,
        clawID: String,
        tunnel: MindCoreIDNodeTunnel,
        bridge: MacNodeMindCoreIDBridge,
        trustStore: MindCoreIDNodeNativeTrustStore)
    {
        self.logicalOrigin = logicalOrigin
        self.clawID = clawID
        self.trustStore = trustStore
        self.tunnel = tunnel
        self.bridge = bridge
        self.workerGatewayURL = bridge.gatewayURL
        self.sessionBox = WebSocketSessionBox(session: MindCoreIDNodeWebSocketSession(
            tunnel: tunnel, logicalOrigin: logicalOrigin))
    }

    /// Saved enrollment selects W and its pinned target, but is not dialing authority.
    /// The store's lifecycle guard remains authoritative throughout preparation.
    static func prepare(
        selection: MacNodeMindCoreIDTarget,
        authority: MacNodeMindCoreIDRouteAuthority,
        onInvalidated: @escaping @Sendable () -> Void) async throws -> MacNodeMindCoreIDTransport
    {
        let store = MindCoreIDNodeNativeTrustStore(
            databaseURL: selection.databaseURL,
            enrollmentID: selection.enrollmentID,
            assertCurrent: { try authority.check() })
        do {
            return try await self.prepare(
                selection: selection, trustStore: store, onInvalidated: onInvalidated)
        } catch {
            await store.close()
            throw error
        }
    }

    private static func prepare(
        selection: MacNodeMindCoreIDTarget,
        trustStore: MindCoreIDNodeNativeTrustStore,
        onInvalidated: @escaping @Sendable () -> Void) async throws -> MacNodeMindCoreIDTransport
    {
        let hostname = selection.hostname
        guard let enrollment = try await trustStore.savedEnrollment(hostname: hostname),
              enrollment.enrollmentID == selection.enrollmentID
        else {
            throw MindCoreIDNodeEnrollmentError.notAdmitted
        }
        let identity = try await MindCoreIDNodeIdentity.loadOrCreate(store: selection.identityStore)
        let client = MindCoreIDNodeEnrollmentClient(trustStore: trustStore)
        let target = try await client.refresh(hostname: hostname, enrollment: enrollment, identity: identity)
        guard let origin = URL(string: "wss://\(target.hostname)/") else {
            throw MindCoreIDNodeEnrollmentError.wrongHost
        }
        try Task.checkCancellation()
        let endpoint = try await MindCoreIDNodeNativeEndpoint.bind(identity: identity, relayURL: target.relayURL)
        let tunnel = self.makeTunnel(
            endpoint: endpoint,
            relayURL: target.relayURL,
            verifiedTarget: {
                let refreshed = try await client.refresh(hostname: hostname, enrollment: enrollment, identity: identity)
                return (refreshed.serverKey, refreshed.relayURL)
            }, onInvalidated: onInvalidated)
        do {
            let bridge = try await MacNodeMindCoreIDBridge.start(
                tunnel: tunnel,
                logicalOrigin: origin,
                onUnexpectedStop: onInvalidated)
            do {
                try Task.checkCancellation()
                return MacNodeMindCoreIDTransport(
                    logicalOrigin: origin,
                    clawID: target.state.clawID,
                    tunnel: tunnel,
                    bridge: bridge,
                    trustStore: trustStore)
            } catch {
                await bridge.shutdown()
                throw error
            }
        } catch {
            await tunnel.shutdown()
            throw error
        }
    }

    static func makeTunnel(
        endpoint: any MindCoreIDNodeEndpoint,
        relayURL: URL,
        verifiedTarget: @escaping @Sendable () async throws -> (serverKey: String, relayURL: URL),
        onInvalidated: @escaping @Sendable () -> Void) -> MindCoreIDNodeTunnel
    {
        MindCoreIDNodeTunnel(
            endpoint: endpoint,
            verifiedServerKey: {
                let refreshed = try await verifiedTarget()
                // The endpoint and tunnel bind one relay; the coordinator must replace both.
                guard refreshed.relayURL == relayURL else {
                    onInvalidated()
                    throw MindCoreIDNodeTransportError.closed
                }
                return refreshed.serverKey
            }, relayURL: relayURL)
    }

    func shutdown() async {
        // Release upstream reads before draining the local bridge's accepted handlers.
        await self.tunnel.shutdown()
        await self.bridge.shutdown()
        await self.trustStore.close()
    }
}
