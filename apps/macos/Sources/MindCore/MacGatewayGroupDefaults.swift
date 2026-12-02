import Foundation
import MindCoreChatUI
import MindCoreProtocol

@MainActor
enum MacGatewayGroupDefaults {
    static func browser(connection: MindCoreSessionMenuConnection) -> MindCoreGroupDefaultsBrowser {
        // ui/src/components/app-sidebar.ts:93–125: browse the Gateway, including remote hosts,
        // and retain the captured connection's lease for both filesystem operations.
        MindCoreGroupDefaultsBrowser(
            listDirectory: { path in
                try await JSONDecoder().decode(
                    FsListDirResult.self,
                    from: connection.request(MindCoreChatGatewayRequests.groupDefaultsDirectory(path)))
            },
            inspectRepository: { path in
                let result = try await JSONDecoder().decode(
                    WorktreesBranchesResult.self,
                    from: connection.request(MindCoreChatGatewayRequests.groupDefaultsRepository(path)))
                return result.repositorystatus ?? .unavailable
            })
    }
}
