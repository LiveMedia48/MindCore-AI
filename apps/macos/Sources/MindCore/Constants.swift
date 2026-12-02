import Foundation

// Stable identifier used for both the macOS LaunchAgent label and Nix-managed defaults suite.
// nix-mindcore writes app defaults into this suite to survive app bundle identifier churn.
let launchdLabel = "ai.mindcore.mac"
var gatewayLaunchdLabel: String {
    AppProfile.current.gatewayLaunchAgentLabel
}

let nodeLaunchdLabel = "ai.mindcore.node"
let onboardingVersionKey = "mindcore.onboardingVersion"
let onboardingSeenKey = "mindcore.onboardingSeen"
/// Fingerprint of the config file's `gateway` section at the moment the user chose "Set up later".
/// While it matches the file, the app has no primary Gateway; any other writer's edit retires it.
let primaryGatewayDeferredFingerprintKey = "mindcore.primaryGatewayDeferredFingerprint"
let onboardingSystemAgentPendingKey = "mindcore.onboardingSystemAgentPending"
// Pre-rename releases persisted pending activations under the Crestodian key.
let onboardingSystemAgentPendingRetiredKey = "mindcore.onboardingCrestodianPending"
let currentOnboardingVersion = 8
let pauseDefaultsKey = "mindcore.pauseEnabled"
let iconAnimationsEnabledKey = "mindcore.iconAnimationsEnabled"
let swabbleEnabledKey = "mindcore.swabbleEnabled"
let swabbleTriggersKey = "mindcore.swabbleTriggers"
let voiceWakeTriggerChimeKey = "mindcore.voiceWakeTriggerChime"
let voiceWakeSendChimeKey = "mindcore.voiceWakeSendChime"
let showDockIconKey = "mindcore.showDockIcon"
let nativeExperienceEnabledKey = "mindcore.nativeExperienceEnabled"
let appIconStyleKey = "mindcore.appIconStyle"
let defaultVoiceWakeTriggers = ["mindcore"]
let voiceWakeMaxWords = 32
let voiceWakeMaxWordLength = 64
let voiceWakeMicKey = "mindcore.voiceWakeMicID"
let voiceWakeMicNameKey = "mindcore.voiceWakeMicName"
let voiceWakeLocaleKey = "mindcore.voiceWakeLocaleID"
let voiceWakeAdditionalLocalesKey = "mindcore.voiceWakeAdditionalLocaleIDs"
let voicePushToTalkEnabledKey = "mindcore.voicePushToTalkEnabled"
let voiceWakeTriggersTalkModeKey = "mindcore.voiceWakeTriggersTalkMode"
let talkEnabledKey = "mindcore.talkEnabled"
let talkRealtimeRelayEnabledKey = "mindcore.talkRealtimeRelayEnabled"
let talkPhaseSoundsEnabledKey = "mindcore.talkPhaseSoundsEnabled"
let talkShiftToStopEnabledKey = "mindcore.talkShiftToStopEnabled"
let iconOverrideKey = "mindcore.iconOverride"
let connectionModeKey = "mindcore.connectionMode"
let hostsLocalGatewayWithRemotePrimaryKey = "mindcore.localGateway.hostWithRemotePrimary"
let remoteTargetKey = "mindcore.remoteTarget"
let remoteIdentityKey = "mindcore.remoteIdentity"
let remoteProjectRootKey = "mindcore.remoteProjectRoot"
let remoteCliPathKey = "mindcore.remoteCliPath"
let canvasEnabledKey = "mindcore.canvasEnabled"
let quickChatEnabledKey = "mindcore.quickChatEnabled"
let cameraEnabledKey = "mindcore.cameraEnabled"
let desktopSharingEnabledKey = "mindcore.desktopSharingEnabled"
let computerControlEnabledKey = "mindcore.computerControlEnabled"
let computerControlProviderKey = "mindcore.computerControlProvider"
let cookieSyncEnabledKey = "mindcore.cookieSyncEnabled"
let cookieSyncIntoProfileKey = "mindcore.cookieSyncIntoProfile"
let cookieSyncDomainsKey = "mindcore.cookieSyncDomains"

func isTalkRealtimeRelayEnabled(defaults: UserDefaults = AppDefaults.standard) -> Bool {
    defaults.object(forKey: talkRealtimeRelayEnabledKey) as? Bool ?? false
}

func isComputerControlEnabled(
    defaults: UserDefaults = AppDefaults.standard,
    launchPlan: AppLaunchRuntimePlan = .current) -> Bool
{
    // object(forKey:) preserves an explicit false; bool(forKey:) would conflate it with an unset default.
    let storedValue = defaults.object(forKey: computerControlEnabledKey) as? Bool ?? true
    return launchPlan.resolveComputerControlEnabled(storedValue)
}

let activeComputerPresenceEnabledKey = "mindcore.activeComputerPresenceEnabled"
let locationModeKey = "mindcore.locationMode"
let locationPreciseKey = "mindcore.locationPreciseEnabled"
let peekabooBridgeEnabledKey = "mindcore.peekabooBridgeEnabled"
let deepLinkKeyKey = "mindcore.deepLinkKey"
let cliInstallPromptedVersionKey = "mindcore.cliInstallPromptedVersion"
let cliInstallPolicyKey = "mindcore.cliInstallPolicy"
let cliManagedRestartPendingKey = "mindcore.cliManagedRestartPending"
let postAppUpdateReceiptKey = "mindcore.postAppUpdateReceipt"
let lastLaunchedAppVersionKey = "mindcore.lastLaunchedAppVersion"
let cliValidatedExecutableKey = "mindcore.cliValidatedExecutable"
let cliValidatedVersionKey = "mindcore.cliValidatedVersion"
let macNodeIdentityProfileKey = "mindcore.macNodeIdentityProfile"
let heartbeatsEnabledKey = "mindcore.heartbeatsEnabled"
let debugPaneEnabledKey = "mindcore.debugPaneEnabled"
let debugFileLogEnabledKey = "mindcore.debug.fileLogEnabled"
let appLogLevelKey = "mindcore.debug.appLogLevel"

let nativeConversationForcedKey = "mindcore.chat.useNativeConversation"
