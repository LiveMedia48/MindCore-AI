import Foundation
import MindCoreKit
import Testing
@testable import MindCore

@MainActor
struct MacNodeMindCoreIDSelectionStoreTests {
    @Test
    func `reopened selection retains enrollment identity but no credentials or dialing authority`() throws {
        let suite = "NodeSelectionTests.\(UUID().uuidString)"
        let defaults = try #require(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let database = URL(fileURLWithPath: "/unused-profile/node-enrollment.sqlite")
        let id = UUID()
        let store = MacNodeMindCoreIDSelectionStore(defaults: defaults, databaseURL: database)
        #expect(try store.load() == nil)
        store.save(MacNodeMindCoreIDTarget(
            hostname: "node.example.invalid",
            enrollmentID: id,
            databaseURL: database,
            identityStore: MindCoreIDNodeIdentityKeychainStore(enrollmentID: id)))
        let reopened = try MacNodeMindCoreIDSelectionStore(
            defaults: #require(UserDefaults(suiteName: suite)), databaseURL: database)
        let selected = try #require(try reopened.load())
        #expect(selected.hostname == "node.example.invalid")
        #expect(selected.enrollmentID == id)
        #expect(selected.databaseURL == database)
        #expect(defaults.dictionary(forKey: "mindcore.mac.node.openClawID.target")?.keys.sorted() == [
            "enrollmentID", "hostname",
        ])
        reopened.save(nil)
        #expect(try store.load() == nil)
    }

    @Test(arguments: ["not-a-uuid", ""])
    func `malformed saved selection is an error rather than an operator fallback`(id: String) throws {
        let suite = "NodeSelectionInvalidTests.\(UUID().uuidString)"
        let defaults = try #require(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        defaults.set(
            ["hostname": "node.example.invalid", "enrollmentID": id],
            forKey: "mindcore.mac.node.openClawID.target")
        let store = MacNodeMindCoreIDSelectionStore(
            defaults: defaults, databaseURL: URL(fileURLWithPath: "/unused-profile/node-enrollment.sqlite"))
        #expect(throws: MacNodeMindCoreIDSelectionStore.LoadError.self) { try store.load() }
    }
}
