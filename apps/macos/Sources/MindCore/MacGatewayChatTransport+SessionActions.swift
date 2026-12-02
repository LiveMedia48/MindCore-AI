import Foundation
import MindCoreChatUI

extension MacGatewayChatTransport {
    func loadAgents(onUpdate: @escaping MindCoreChatAgentCatalogUpdate) async throws {
        // The window's first catalog load can precede its event subscription connecting.
        let serverLease = try await self.connection.acquireServerLease()
        try await self.requireCurrentOutboxGateway()
        try await self.loadAgents(ifCurrentServerLease: serverLease, onUpdate: onUpdate)
    }

    private func loadAgents(
        ifCurrentServerLease serverLease: GatewayConnection.ServerLease,
        onUpdate: MindCoreChatAgentCatalogUpdate) async throws
    {
        try await MindCoreChatAgentsListResponse.load(
            request: self.leasedRequest(serverLease),
            isCurrent: { await self.connection.isCurrentServerLease(serverLease) },
            onUpdate: onUpdate)
    }

    func createSession(
        key: String,
        label: String?,
        agentID: String?,
        parentSessionKey: String?,
        worktree: Bool?,
        worktreeBaseRef: String?) async throws -> MindCoreChatCreateSessionResponse
    {
        guard let lease = await self.acquireNewSessionRouteLease() else {
            throw MindCoreChatTransportSendError.notDispatched
        }
        return try await lease.createSession(
            key: key,
            label: label,
            agentID: agentID,
            parentSessionKey: parentSessionKey,
            worktree: worktree,
            worktreeBaseRef: worktreeBaseRef)
    }

    func acquireNewSessionRouteLease() async -> MindCoreChatNewSessionRouteLease? {
        guard let serverLease = await self.connection.captureServerLease() else { return nil }
        guard await self.currentOutboxGatewayMatchesConnection() else { return nil }
        let request = self.leasedRequest(serverLease)
        return MindCoreChatNewSessionRouteLease(
            loadAgents: { onUpdate in
                try await self.loadAgents(ifCurrentServerLease: serverLease, onUpdate: onUpdate)
            },
            createSession: { key, label, explicitAgentID, parentSessionKey, worktree, worktreeBaseRef in
                let agentID = explicitAgentID
                    ?? MindCoreChatSessionKey.agentID(from: key)
                    ?? parentSessionKey.flatMap { MindCoreChatSessionKey.agentID(from: $0) }
                let createRequest = MindCoreChatGatewayRequests.createSession(
                    key: key,
                    agentID: agentID,
                    label: label,
                    parentSessionKey: parentSessionKey,
                    worktree: worktree,
                    worktreeBaseRef: worktreeBaseRef)
                let data = try await request(createRequest)
                return try JSONDecoder().decode(MindCoreChatCreateSessionResponse.self, from: data)
            })
    }

    func acquireSessionGroupsRouteLease() async -> MindCoreChatSessionGroupsRouteLease? {
        guard let serverLease = await self.connection.captureServerLease() else { return nil }
        guard await self.currentOutboxGatewayMatchesConnection() else { return nil }
        let request = self.leasedRequest(serverLease)
        return MindCoreChatSessionGroupsRouteLease(
            listGroups: {
                let data = try await request(MindCoreChatGatewayRequests.sessionGroupsList())
                return try JSONDecoder().decode(MindCoreChatSessionGroupsResponse.self, from: data)
            },
            putGroups: { names in
                let data = try await request(MindCoreChatGatewayRequests.sessionGroupsPut(names: names))
                return try JSONDecoder().decode(MindCoreChatSessionGroupsMutationResponse.self, from: data)
            },
            renameGroup: { name, to in
                let data = try await request(MindCoreChatGatewayRequests.sessionGroupsRename(name: name, to: to))
                return try JSONDecoder().decode(MindCoreChatSessionGroupsMutationResponse.self, from: data)
            },
            deleteGroup: { name in
                let data = try await request(MindCoreChatGatewayRequests.sessionGroupsDelete(name: name))
                return try JSONDecoder().decode(MindCoreChatSessionGroupsMutationResponse.self, from: data)
            })
    }

    func acquireSessionMutationRouteLease() async -> MindCoreChatSessionMutationRouteLease? {
        guard let serverLease = await self.connection.captureServerLease() else { return nil }
        guard await self.currentOutboxGatewayMatchesConnection() else { return nil }
        let unreadAckContract = await self.connection.supportsServerCapability(
            .sessionUnreadAckContract,
            ifCurrentServerLease: serverLease)
        let transport = self
        return await MindCoreChatSessionMutationRouteLease(
            sessionTarget: { transport.sessionTarget(for: $0) },
            unreadAckContract: unreadAckContract,
            allowPinWrites: self.connection.supportsServerCapability(
                .personalSessionPins,
                ifCurrentServerLease: serverLease) == true,
            receivesPatchReceipts: true,
            request: self.leasedRequest(serverLease))
    }

    func requestChatSessionAction(_ request: MindCoreChatGatewayRequest) async throws -> Data {
        guard let serverLease = await self.connection.captureServerLease() else {
            throw MindCoreChatTransportSendError.notDispatched
        }
        try await self.requireCurrentOutboxGateway()
        return try await self.connection.request(
            request,
            ifCurrentServerLease: serverLease)
    }

    private func leasedRequest(
        _ serverLease: GatewayConnection.ServerLease)
        -> @Sendable (MindCoreChatGatewayRequest) async throws -> Data
    {
        { request in
            try await self.connection.request(request, ifCurrentServerLease: serverLease)
        }
    }
}
