import Foundation
import MindCoreKit

extension NodeAppModel {
    private static let watchRiskPriorities: [(risk: MindCoreWatchRisk, priority: MindCoreNotificationPriority)] = [
        (.low, .passive),
        (.medium, .active),
        (.high, .timeSensitive),
    ]

    static func normalizeWatchNotifyParams(_ params: MindCoreWatchNotifyParams) -> MindCoreWatchNotifyParams {
        var normalized = params
        normalized.title = params.title.trimmingCharacters(in: .whitespacesAndNewlines)
        normalized.body = params.body.trimmingCharacters(in: .whitespacesAndNewlines)
        normalized.promptId = self.trimmedOrNil(params.promptId)
        normalized.sessionKey = self.trimmedOrNil(params.sessionKey)
        normalized.gatewayStableID = self.trimmedOrNil(params.gatewayStableID)
        normalized.kind = self.trimmedOrNil(params.kind)
        normalized.details = self.trimmedOrNil(params.details)
        normalized.priority = params.priority ?? self.watchRiskPriorities.first { $0.risk == params.risk }?.priority
        normalized.risk = params.risk ?? self.watchRiskPriorities.first { $0.priority == normalized.priority }?.risk

        let normalizedActions = self.normalizeWatchActions(
            params.actions,
            kind: normalized.kind,
            promptId: normalized.promptId)
        normalized.actions = normalizedActions.isEmpty ? nil : normalizedActions
        return normalized
    }

    static func normalizeWatchActions(
        _ actions: [MindCoreWatchAction]?,
        kind: String?,
        promptId: String?) -> [MindCoreWatchAction]
    {
        let provided = (actions ?? []).compactMap { action -> MindCoreWatchAction? in
            let id = action.id.trimmingCharacters(in: .whitespacesAndNewlines)
            let label = action.label.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !id.isEmpty, !label.isEmpty else { return nil }
            return MindCoreWatchAction(
                id: id,
                label: label,
                style: self.trimmedOrNil(action.style))
        }
        if !provided.isEmpty {
            return Array(provided.prefix(4))
        }

        // Only auto-insert quick actions when this is a prompt/decision flow.
        guard promptId?.isEmpty == false else {
            return []
        }

        let normalizedKind = kind?.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() ?? ""
        let actions: [MindCoreWatchAction] = if normalizedKind.contains("approval") || normalizedKind
            .contains("approve")
        {
            [
                MindCoreWatchAction(id: "approve", label: "Approve"),
                MindCoreWatchAction(id: "decline", label: "Decline", style: "destructive"),
            ]
        } else {
            [
                MindCoreWatchAction(id: "done", label: "Done"),
                MindCoreWatchAction(id: "snooze_10m", label: "Snooze 10m"),
            ]
        }
        return actions + [
            MindCoreWatchAction(id: "open_phone", label: "Open iPhone"),
            MindCoreWatchAction(id: "escalate", label: "Escalate"),
        ]
    }

    static func trimmedOrNil(_ value: String?) -> String? {
        let trimmed = value?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        return trimmed.isEmpty ? nil : trimmed
    }
}
