package ai.mindcore.app.node

import ai.mindcore.app.gateway.InvokeResult
import ai.mindcore.app.protocol.MindCoreCalendarCommand
import ai.mindcore.app.protocol.MindCoreCallLogCommand
import ai.mindcore.app.protocol.MindCoreCameraCommand
import ai.mindcore.app.protocol.MindCoreCapability
import ai.mindcore.app.protocol.MindCoreContactsCommand
import ai.mindcore.app.protocol.MindCoreDeviceCommand
import ai.mindcore.app.protocol.MindCoreLocationCommand
import ai.mindcore.app.protocol.MindCoreMobileUiCommand
import ai.mindcore.app.protocol.MindCoreMotionCommand
import ai.mindcore.app.protocol.MindCoreNotificationsCommand
import ai.mindcore.app.protocol.MindCorePhotosCommand
import ai.mindcore.app.protocol.MindCoreSmsCommand
import ai.mindcore.app.protocol.MindCoreSystemCommand
import ai.mindcore.app.protocol.MindCoreTalkCommand

/** Owns Android command bindings and their live advertised/invoke availability. */
class InvokeDispatcher(
  cameraHandler: CameraHandler,
  locationHandler: LocationHandler,
  deviceHandler: DeviceHandler,
  notificationsHandler: NotificationsHandler,
  systemHandler: SystemHandler,
  talkHandler: TalkHandler,
  photosHandler: PhotosHandler,
  contactsHandler: ContactsHandler,
  calendarHandler: CalendarHandler,
  motionHandler: MotionHandler,
  smsHandler: SmsHandler,
  debugHandler: DebugHandler,
  callLogHandler: CallLogHandler,
  mobileUiHandler: MobileUiHandler,
  private val isForeground: () -> Boolean,
  cameraEnabled: () -> Boolean,
  locationEnabled: () -> Boolean,
  sendSmsAvailable: () -> Boolean,
  private val readSmsAvailable: () -> Boolean,
  smsSearchPossible: () -> Boolean,
  callLogAvailable: () -> Boolean,
  photosAvailable: () -> Boolean,
  installedAppsSharingEnabled: () -> Boolean,
  debugBuild: () -> Boolean,
  motionActivityAvailable: () -> Boolean,
  motionPedometerAvailable: () -> Boolean,
  mobileUiAvailable: () -> Boolean,
  private val voiceWakeAvailable: () -> Boolean,
) {
  private class CommandGate(
    val isAvailable: () -> Boolean,
    val unavailable: InvokeResult,
    val isAdvertised: () -> Boolean = isAvailable,
  )

  private class Command(
    val name: String,
    val invoke: suspend (String?) -> InvokeResult,
    val gate: CommandGate? = null,
    val requiresForeground: Boolean = false,
  )

  private val cameraGate =
    CommandGate(cameraEnabled, nodeInvokeError("CAMERA_DISABLED", "enable Camera in Settings"))
  private val locationGate =
    CommandGate(locationEnabled, nodeInvokeError("LOCATION_DISABLED", "enable Location in Settings"))
  private val motionActivityGate =
    CommandGate(motionActivityAvailable, nodeInvokeError("MOTION_UNAVAILABLE", "accelerometer not available"))
  private val motionPedometerGate =
    CommandGate(motionPedometerAvailable, nodeInvokeError("PEDOMETER_UNAVAILABLE", "step counter not available"))
  private val smsUnavailable = nodeInvokeError("SMS_UNAVAILABLE", "SMS not available on this device")
  private val smsSendGate = CommandGate(sendSmsAvailable, smsUnavailable)
  private val smsSearchGate =
    CommandGate(
      isAvailable = { readSmsAvailable() || smsSearchPossible() },
      unavailable = smsUnavailable,
      // Search is advertised before READ_SMS is granted so its handler can request permission.
      isAdvertised = smsSearchPossible,
    )
  private val callLogGate =
    CommandGate(callLogAvailable, nodeInvokeError("CALL_LOG_UNAVAILABLE", "call log not available on this build"))
  private val photosGate =
    CommandGate(photosAvailable, nodeInvokeError("PHOTOS_UNAVAILABLE", "photos not available on this build"))
  private val installedAppsGate =
    CommandGate(installedAppsSharingEnabled, nodeInvokeError("INSTALLED_APPS_SHARING_DISABLED", "enable Installed Apps in Settings"))
  private val debugGate =
    CommandGate(debugBuild, nodeInvokeError("INVALID_REQUEST", "unknown command"))
  private val mobileUiGate =
    CommandGate(mobileUiAvailable, nodeInvokeError("MOBILE_UI_UNAVAILABLE", "accessibility service is not connected"))

  // Keep protocol ordering stable. The same entries advertise and dispatch each bound handler.
  private val commands =
    listOf(
      Command(MindCoreSystemCommand.Notify.rawValue, systemHandler::handleSystemNotify),
      Command(MindCoreTalkCommand.PttStart.rawValue, talkHandler::handlePttStart),
      Command(MindCoreTalkCommand.PttStop.rawValue, talkHandler::handlePttStop),
      Command(MindCoreTalkCommand.PttCancel.rawValue, talkHandler::handlePttCancel),
      Command(MindCoreTalkCommand.PttOnce.rawValue, talkHandler::handlePttOnce, requiresForeground = true),
      Command(MindCoreCameraCommand.List.rawValue, cameraHandler::handleList, cameraGate, requiresForeground = true),
      Command(MindCoreCameraCommand.Snap.rawValue, cameraHandler::handleSnap, cameraGate, requiresForeground = true),
      Command(MindCoreCameraCommand.Clip.rawValue, cameraHandler::handleClip, cameraGate, requiresForeground = true),
      Command(MindCoreLocationCommand.Get.rawValue, locationHandler::handleLocationGet, locationGate),
      Command(MindCoreDeviceCommand.Status.rawValue, deviceHandler::handleDeviceStatus),
      Command(MindCoreDeviceCommand.Info.rawValue, deviceHandler::handleDeviceInfo),
      Command(MindCoreDeviceCommand.Permissions.rawValue, deviceHandler::handleDevicePermissions),
      Command(MindCoreDeviceCommand.Health.rawValue, deviceHandler::handleDeviceHealth),
      Command(MindCoreDeviceCommand.Apps.rawValue, deviceHandler::handleDeviceApps, installedAppsGate),
      Command(MindCoreNotificationsCommand.List.rawValue, notificationsHandler::handleNotificationsList),
      Command(MindCoreNotificationsCommand.Actions.rawValue, notificationsHandler::handleNotificationsActions),
      Command(MindCorePhotosCommand.Latest.rawValue, photosHandler::handlePhotosLatest, photosGate),
      Command(MindCoreContactsCommand.Search.rawValue, contactsHandler::handleContactsSearch),
      Command(MindCoreContactsCommand.Add.rawValue, contactsHandler::handleContactsAdd),
      Command(MindCoreCalendarCommand.Events.rawValue, calendarHandler::handleCalendarEvents),
      Command(MindCoreCalendarCommand.Add.rawValue, calendarHandler::handleCalendarAdd),
      Command(MindCoreMotionCommand.Activity.rawValue, motionHandler::handleMotionActivity, motionActivityGate),
      Command(MindCoreMotionCommand.Pedometer.rawValue, motionHandler::handleMotionPedometer, motionPedometerGate),
      Command(MindCoreSmsCommand.Send.rawValue, smsHandler::handleSmsSend, smsSendGate),
      Command(MindCoreSmsCommand.Search.rawValue, smsHandler::handleSmsSearch, smsSearchGate),
      Command(MindCoreCallLogCommand.Search.rawValue, callLogHandler::handleCallLogSearch, callLogGate),
      Command(MindCoreMobileUiCommand.Observe.rawValue, mobileUiHandler::handleObserve, mobileUiGate),
      Command(MindCoreMobileUiCommand.Act.rawValue, mobileUiHandler::handleAct, mobileUiGate),
      Command("debug.logs", { debugHandler.handleLogs() }, debugGate),
      Command("debug.ed25519", { debugHandler.handleEd25519() }, debugGate),
    )
  private val commandsByName = commands.associateBy(Command::name)

  suspend fun handleInvoke(
    command: String,
    paramsJson: String?,
  ): InvokeResult {
    val binding = commandsByName[command] ?: return nodeInvokeError("INVALID_REQUEST", "unknown command")
    if (binding.requiresForeground && !isForeground()) {
      return nodeInvokeError("NODE_BACKGROUND_UNAVAILABLE", "command requires foreground")
    }
    val gate = binding.gate
    if (gate != null && !gate.isAvailable()) return gate.unavailable
    return binding.invoke(paramsJson)
  }

  fun buildInvokeCommands(): List<String> = commands.filter { it.gate?.isAdvertised?.invoke() != false }.map(Command::name)

  fun buildCapabilities(): List<String> =
    buildList {
      add(MindCoreCapability.Device.rawValue)
      add(MindCoreCapability.Notifications.rawValue)
      add(MindCoreCapability.System.rawValue)
      if (cameraGate.isAvailable()) add(MindCoreCapability.Camera.rawValue)
      // A promptable search alone does not advertise the SMS capability.
      if (smsSendGate.isAvailable() || readSmsAvailable()) add(MindCoreCapability.Sms.rawValue)
      add(MindCoreCapability.Talk.rawValue)
      if (locationGate.isAvailable()) add(MindCoreCapability.Location.rawValue)
      if (photosGate.isAvailable()) add(MindCoreCapability.Photos.rawValue)
      add(MindCoreCapability.Contacts.rawValue)
      add(MindCoreCapability.Calendar.rawValue)
      if (motionActivityGate.isAvailable() || motionPedometerGate.isAvailable()) add(MindCoreCapability.Motion.rawValue)
      if (callLogGate.isAvailable()) add(MindCoreCapability.CallLog.rawValue)
      if (voiceWakeAvailable()) add(MindCoreCapability.VoiceWake.rawValue)
      if (mobileUiGate.isAvailable()) add(MindCoreCapability.MobileUI.rawValue)
    }
}

/** Talk-mode command adapter implemented by the voice subsystem. */
interface TalkHandler {
  /** Starts a push-to-talk capture session and keeps it open until stop or cancel. */
  suspend fun handlePttStart(paramsJson: String?): InvokeResult

  /** Finishes the active push-to-talk capture and submits recognized speech. */
  suspend fun handlePttStop(paramsJson: String?): InvokeResult

  /** Aborts the active push-to-talk capture without submitting speech. */
  suspend fun handlePttCancel(paramsJson: String?): InvokeResult

  /** Runs a bounded one-shot push-to-talk capture. */
  suspend fun handlePttOnce(paramsJson: String?): InvokeResult
}
