import MindCoreChatUI
import XCTest
@testable import MindCore

@MainActor
final class SessionListApprovalIndexTests: XCTestCase {
    func testApprovalIndexFollowsSelectedAgent() {
        let row = MindCoreChatSessionEntry(key: "notes", updatedAt: 1, label: "Notes")
        let request = MindCoreChatAttentionRequest(
            id: "review",
            kind: .approval,
            sessionKey: "agent:research:notes",
            agentID: "research",
            createdAtMs: 0,
            expiresAtMs: 1,
            preview: "Review notes")
        let index = SessionListApprovalIndex()
        func match(_ agent: String) -> MindCoreChatAttentionRequest? {
            index.resolve(
                [request],
                sessions: [row],
                mainSessionKey: "agent:main:main",
                defaultAgentID: agent,
                routingContract: nil)[row]
        }
        XCTAssertEqual(match("research")?.id, request.id)
        XCTAssertNil(match("main"))
        XCTAssertEqual(match("research")?.id, request.id)
    }
}
