import Foundation

public enum MindCoreHealthCommand: String, Codable, Sendable {
    case summary = "health.summary"
}

public enum MindCoreHealthSummaryPeriod: String, Codable, Sendable, CaseIterable {
    case today
}

public struct MindCoreHealthSummaryParams: Codable, Sendable, Equatable {
    public var period: MindCoreHealthSummaryPeriod

    public init(period: MindCoreHealthSummaryPeriod) {
        self.period = period
    }
}

public struct MindCoreHealthSummaryPayload: Codable, Sendable, Equatable {
    public var period: MindCoreHealthSummaryPeriod
    public var startISO: String
    public var endISO: String
    public var timeZoneIdentifier: String
    public var stepCount: Int?
    public var sleepDurationMinutes: Int?
    public var restingHeartRateBpm: Double?
    public var workoutCount: Int?
    public var workoutDurationMinutes: Int?

    public init(
        period: MindCoreHealthSummaryPeriod,
        startISO: String,
        endISO: String,
        timeZoneIdentifier: String,
        stepCount: Int?,
        sleepDurationMinutes: Int?,
        restingHeartRateBpm: Double?,
        workoutCount: Int?,
        workoutDurationMinutes: Int?)
    {
        self.period = period
        self.startISO = startISO
        self.endISO = endISO
        self.timeZoneIdentifier = timeZoneIdentifier
        self.stepCount = stepCount
        self.sleepDurationMinutes = sleepDurationMinutes
        self.restingHeartRateBpm = restingHeartRateBpm
        self.workoutCount = workoutCount
        self.workoutDurationMinutes = workoutDurationMinutes
    }
}
