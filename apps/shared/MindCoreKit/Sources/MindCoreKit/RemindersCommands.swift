import Foundation

public enum MindCoreRemindersCommand: String, Codable, Sendable {
    case list = "reminders.list"
    case add = "reminders.add"
}

public enum MindCoreReminderStatusFilter: String, Codable, Sendable {
    case incomplete
    case completed
    case all
}

public struct MindCoreRemindersListParams: Codable, Sendable, Equatable {
    public var status: MindCoreReminderStatusFilter?
    public var limit: Int?

    public init(status: MindCoreReminderStatusFilter? = nil, limit: Int? = nil) {
        self.status = status
        self.limit = limit
    }
}

public struct MindCoreRemindersAddParams: Codable, Sendable, Equatable {
    public var title: String
    public var dueISO: String?
    public var notes: String?
    public var listId: String?
    public var listName: String?

    public init(
        title: String,
        dueISO: String? = nil,
        notes: String? = nil,
        listId: String? = nil,
        listName: String? = nil)
    {
        self.title = title
        self.dueISO = dueISO
        self.notes = notes
        self.listId = listId
        self.listName = listName
    }
}

public struct MindCoreReminderPayload: Codable, Sendable, Equatable {
    public var identifier: String
    public var title: String
    public var dueISO: String?
    public var completed: Bool
    public var listName: String?
    public var notes: String?

    public init(
        identifier: String,
        title: String,
        dueISO: String? = nil,
        completed: Bool,
        listName: String? = nil,
        notes: String? = nil)
    {
        self.identifier = identifier
        self.title = title
        self.dueISO = dueISO
        self.completed = completed
        self.listName = listName
        self.notes = notes
    }
}

public struct MindCoreRemindersListPayload: Codable, Sendable, Equatable {
    public var reminders: [MindCoreReminderPayload]

    public init(reminders: [MindCoreReminderPayload]) {
        self.reminders = reminders
    }
}

public struct MindCoreRemindersAddPayload: Codable, Sendable, Equatable {
    public var reminder: MindCoreReminderPayload

    public init(reminder: MindCoreReminderPayload) {
        self.reminder = reminder
    }
}
