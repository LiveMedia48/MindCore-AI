import Foundation
import Testing
@testable import MindCoreKit

struct HealthCommandsTests {
    @Test func `health summary periods use the node command wire values`() throws {
        #expect(MindCoreHealthCommand.summary.rawValue == "health.summary")
        #expect(MindCoreHealthSummaryPeriod.allCases.map(\.rawValue) == ["today"])

        let params = MindCoreHealthSummaryParams(period: .today)
        let data = try JSONEncoder().encode(params)
        #expect(String(decoding: data, as: UTF8.self) == #"{"period":"today"}"#)
    }
}
