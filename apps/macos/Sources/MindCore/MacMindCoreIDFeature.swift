import MindCoreKit

/// MindCore ID entry points appear only in builds that package the native transport
/// (`MINDCORE_IROH_NATIVE=1`); other builds hide the feature entirely.
enum MacMindCoreIDFeature {
    static var isEnabled: Bool {
        MindCoreIDNodeNativeEndpoint.isPackaged
    }
}
