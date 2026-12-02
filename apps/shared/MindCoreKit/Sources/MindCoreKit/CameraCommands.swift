import Foundation

public enum MindCoreCameraCommand: String, Codable, Sendable {
    case list = "camera.list"
    case snap = "camera.snap"
    case clip = "camera.clip"
    case ptzStatus = "camera.ptz.status"
    case ptzControl = "camera.ptz.control"
}

public enum MindCoreCameraPTZOperation: String, Codable, Sendable {
    case set
    case move
    case home
}

public struct MindCoreCameraPTZAxisValues: Codable, Sendable, Equatable {
    public var panDegrees: Double?
    public var tiltDegrees: Double?
    public var zoomPercent: Double?

    public init(
        panDegrees: Double? = nil,
        tiltDegrees: Double? = nil,
        zoomPercent: Double? = nil)
    {
        self.panDegrees = panDegrees
        self.tiltDegrees = tiltDegrees
        self.zoomPercent = zoomPercent
    }
}

public struct MindCoreCameraPTZStatusParams: Codable, Sendable, Equatable {
    public var deviceId: String

    public init(deviceId: String) {
        self.deviceId = deviceId
    }
}

public struct MindCoreCameraPTZControlParams: Codable, Sendable, Equatable {
    public var deviceId: String
    public var operation: MindCoreCameraPTZOperation
    public var target: MindCoreCameraPTZAxisValues?
    public var delta: MindCoreCameraPTZAxisValues?

    public init(
        deviceId: String,
        operation: MindCoreCameraPTZOperation,
        target: MindCoreCameraPTZAxisValues? = nil,
        delta: MindCoreCameraPTZAxisValues? = nil)
    {
        self.deviceId = deviceId
        self.operation = operation
        self.target = target
        self.delta = delta
    }
}

public enum MindCoreCameraFacing: String, Codable, Sendable {
    case back
    case front
}

public enum MindCoreCameraImageFormat: String, Codable, Sendable {
    case jpg
    case jpeg
}

public enum MindCoreCameraVideoFormat: String, Codable, Sendable {
    case mp4
}

public struct MindCoreCameraSnapParams: Codable, Sendable, Equatable {
    public var facing: MindCoreCameraFacing?
    public var maxWidth: Int?
    public var quality: Double?
    public var format: MindCoreCameraImageFormat?
    public var deviceId: String?
    public var delayMs: Int?

    public init(
        facing: MindCoreCameraFacing? = nil,
        maxWidth: Int? = nil,
        quality: Double? = nil,
        format: MindCoreCameraImageFormat? = nil,
        deviceId: String? = nil,
        delayMs: Int? = nil)
    {
        self.facing = facing
        self.maxWidth = maxWidth
        self.quality = quality
        self.format = format
        self.deviceId = deviceId
        self.delayMs = delayMs
    }
}

public struct MindCoreCameraClipParams: Codable, Sendable, Equatable {
    public var facing: MindCoreCameraFacing?
    public var durationMs: Int?
    public var includeAudio: Bool?
    public var format: MindCoreCameraVideoFormat?
    public var deviceId: String?

    public init(
        facing: MindCoreCameraFacing? = nil,
        durationMs: Int? = nil,
        includeAudio: Bool? = nil,
        format: MindCoreCameraVideoFormat? = nil,
        deviceId: String? = nil)
    {
        self.facing = facing
        self.durationMs = durationMs
        self.includeAudio = includeAudio
        self.format = format
        self.deviceId = deviceId
    }
}
