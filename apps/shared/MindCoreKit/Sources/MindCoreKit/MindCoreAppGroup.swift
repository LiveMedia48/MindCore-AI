import Foundation

public enum MindCoreAppGroup {
    public static let canonicalIdentifier = "group.ai.mindcorefoundation.app.shared"

    public static var identifier: String {
        let raw = Bundle.main.object(forInfoDictionaryKey: "MindCoreAppGroupIdentifier") as? String
        return raw?.trimmedNonEmpty ?? self.canonicalIdentifier
    }
}
