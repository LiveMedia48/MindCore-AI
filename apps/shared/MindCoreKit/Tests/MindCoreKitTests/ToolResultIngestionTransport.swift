@testable import MindCoreChatUI

struct ToolResultIngestionTransport: MindCoreChatTransport {
    func requestHistory(sessionKey: String) async throws -> MindCoreChatHistoryPayload {
        .init(sessionKey: sessionKey, sessionId: nil, messages: [], thinkingLevel: nil)
    }

    func sendMessage(
        sessionKey: String,
        message: String,
        thinking: String,
        idempotencyKey: String,
        attachments: [MindCoreChatAttachmentPayload]) async throws -> MindCoreChatSendResponse
    {
        .init(runId: idempotencyKey, status: "started")
    }

    func requestHealth(timeoutMs: Int) async throws -> Bool {
        true
    }

    func events() -> AsyncStream<MindCoreChatTransportEvent> {
        AsyncStream { $0.finish() }
    }
}
