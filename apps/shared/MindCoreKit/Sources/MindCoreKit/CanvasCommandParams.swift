import Foundation

public struct MindCoreCanvasNavigateParams: Codable, Sendable, Equatable {
    public var url: String

    public init(url: String) {
        self.url = url
    }
}

public struct MindCoreCanvasPlacement: Codable, Sendable, Equatable {
    public var x: Double?
    public var y: Double?
    public var width: Double?
    public var height: Double?
}

public struct MindCoreCanvasPresentParams: Codable, Sendable, Equatable {
    public var url: String?
    public var placement: MindCoreCanvasPlacement?

    public init(url: String? = nil, placement: MindCoreCanvasPlacement? = nil) {
        self.url = url
        self.placement = placement
    }
}
