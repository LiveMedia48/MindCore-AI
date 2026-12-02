import CoreLocation
import Foundation
import MindCoreKit

struct MindCoreCameraSnapResult: Encodable, Sendable {
    let format: String
    let base64: String
    let width: Int
    let height: Int
}

struct MindCoreCameraClipResult: Encodable, Sendable {
    let format: String
    let base64: String
    let durationMs: Int
    let hasAudio: Bool
}

struct MindCoreCameraDeviceInfo: Codable, Sendable {
    var id: String
    var name: String
    var position: String
    var deviceType: String
}

protocol CameraServicing: Sendable {
    func listDevices() async -> [MindCoreCameraDeviceInfo]
    func snap(
        params: MindCoreCameraSnapParams,
        defaultFacing: MindCoreCameraFacing) async throws -> MindCoreCameraSnapResult
    func clip(
        params: MindCoreCameraClipParams,
        defaultFacing: MindCoreCameraFacing) async throws -> MindCoreCameraClipResult
}

protocol ScreenRecordingServicing: Sendable {
    func record(
        screenIndex: Int?,
        durationMs: Int?,
        fps: Double?,
        includeAudio: Bool?,
        outPath: String?) async throws -> String
}

@MainActor
protocol LocationServicing: Sendable {
    func authorizationStatus() -> CLAuthorizationStatus
    func accuracyAuthorization() -> CLAccuracyAuthorization
    func authorizationSnapshot() -> LocationAuthorizationSnapshot
    func ensureAuthorization(
        mode: MindCoreLocationMode,
        isCurrent: @MainActor () -> Bool) async -> CLAuthorizationStatus
    func currentLocation(
        params: MindCoreLocationGetParams,
        desiredAccuracy: MindCoreLocationAccuracy,
        maxAgeMs: Int?,
        timeoutMs: Int?) async throws -> CLLocation
    func setBackgroundLocationUpdatesEnabled(_ enabled: Bool)
    func setAuthorizationChangeHandler(
        _ handler: @escaping @MainActor @Sendable (LocationAuthorizationSnapshot) -> Void)
    func startMonitoringSignificantLocationChanges(onUpdate: @escaping @Sendable (CLLocation) -> Void)
    func stopMonitoringSignificantLocationChanges()
}

@MainActor
protocol DeviceStatusServicing: Sendable {
    func status() async throws -> MindCoreDeviceStatusPayload
    func info() -> MindCoreDeviceInfoPayload
}

protocol PhotosServicing: Sendable {
    func latest(params: MindCorePhotosLatestParams) async throws -> MindCorePhotosLatestPayload
}

protocol ContactsServicing: Sendable {
    func search(params: MindCoreContactsSearchParams) async throws -> MindCoreContactsSearchPayload
    func add(params: MindCoreContactsAddParams) async throws -> MindCoreContactsAddPayload
}

protocol CalendarServicing: Sendable {
    func events(params: MindCoreCalendarEventsParams) async throws -> MindCoreCalendarEventsPayload
    func add(params: MindCoreCalendarAddParams) async throws -> MindCoreCalendarAddPayload
}

protocol RemindersServicing: Sendable {
    func list(params: MindCoreRemindersListParams) async throws -> MindCoreRemindersListPayload
    func add(params: MindCoreRemindersAddParams) async throws -> MindCoreRemindersAddPayload
}

protocol MotionServicing: Sendable {
    func activities(params: MindCoreMotionActivityParams) async throws -> MindCoreMotionActivityPayload
    func pedometer(params: MindCorePedometerParams) async throws -> MindCorePedometerPayload
}

typealias WatchMessagingStatus = MindCoreWatchStatusPayload

struct WatchExecApprovalResolveEvent: Codable, Equatable, Sendable {
    var replyId: String
    var approvalId: String
    var gatewayStableID: String?
    var decision: MindCoreWatchExecApprovalDecision
    var sentAtMs: Int64?
    var transport: String
}

typealias WatchExecApprovalSnapshotRequestItem = MindCoreWatchExecApprovalSnapshotRequestItem

struct WatchExecApprovalSnapshotRequestEvent: Equatable, Sendable {
    var requestId: String
    var gatewayStableID: String?
    var heldApprovals: [WatchExecApprovalSnapshotRequestItem] = []
    var sentAtMs: Int64?
    var transport: String
}

struct WatchAppSnapshotRequestEvent: Equatable, Sendable {
    var requestId: String
    var sentAtMs: Int64?
    var transport: String
}

struct WatchAppCommandEvent: Codable, Equatable, Sendable {
    var commandId: String
    var command: MindCoreWatchAppCommand
    var sessionKey: String?
    var gatewayStableID: String?
    var text: String?
    var sentAtMs: Int64?
    var transport: String
}

typealias WatchNotificationSendResult = MindCoreWatchNotifyPayload

protocol WatchMessagingServicing: AnyObject, Sendable {
    func status() async -> WatchMessagingStatus
    func setStatusHandler(_ handler: (@Sendable (WatchMessagingStatus) -> Void)?)
    func setChatDeliveryHandler(
        _ handler: (@Sendable (MindCoreWatchChatDeliveryCommand) async throws -> Void)?)
    func setChatDeliveryReceiptAckHandler(
        _ handler: (@Sendable (MindCoreWatchChatDeliveryReceiptAck) async throws -> Void)?)
    func setLegacyChatRejectedHandler(_ handler: (@Sendable () -> Void)?)
    func setExecApprovalResolveHandler(_ handler: (@Sendable (WatchExecApprovalResolveEvent) -> Void)?)
    func setExecApprovalSnapshotRequestHandler(
        _ handler: (@Sendable (WatchExecApprovalSnapshotRequestEvent) -> Void)?)
    func setAppSnapshotRequestHandler(_ handler: (@Sendable (WatchAppSnapshotRequestEvent) -> Void)?)
    func setAppCommandHandler(_ handler: (@Sendable (WatchAppCommandEvent) -> Void)?)
    func sendDirectNodeSetup(setupCode: String) async throws -> WatchNotificationSendResult
    func sendNotification(
        id: String,
        params: MindCoreWatchNotifyParams,
        gatewayStableID: String?,
        chatDeliveryContext: MindCoreWatchChatDeliveryContext?) async throws -> WatchNotificationSendResult
    func sendExecApprovalPrompt(
        _ message: MindCoreWatchExecApprovalPromptMessage) async throws -> WatchNotificationSendResult
    func sendExecApprovalResolved(
        _ message: MindCoreWatchExecApprovalResolvedMessage) async throws -> WatchNotificationSendResult
    func sendExecApprovalExpired(
        _ message: MindCoreWatchExecApprovalExpiredMessage) async throws -> WatchNotificationSendResult
    func syncExecApprovalSnapshot(
        _ message: MindCoreWatchExecApprovalSnapshotMessage) async throws -> WatchNotificationSendResult
    func syncAppSnapshot(
        _ message: MindCoreWatchAppSnapshotMessage) async throws -> WatchNotificationSendResult
    func sendChatDeliveryReceipt(
        _ receipt: MindCoreWatchChatDeliveryReceipt) async throws -> WatchNotificationSendResult
}
