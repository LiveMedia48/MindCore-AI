import Foundation
import MindCoreProtocol

enum GatewayConnectPayload {
    static func makeClient(
        options: GatewayConnectOptions,
        displayName: String,
        platform: String) -> [String: MindCoreProtocol.AnyCodable]
    {
        var client: [String: MindCoreProtocol.AnyCodable] = [
            "id": MindCoreProtocol.AnyCodable(options.clientId),
            "displayName": MindCoreProtocol.AnyCodable(displayName),
            "version": MindCoreProtocol.AnyCodable(
                Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "dev"),
            "platform": MindCoreProtocol.AnyCodable(platform),
            "mode": MindCoreProtocol.AnyCodable(options.clientMode),
            "instanceId": MindCoreProtocol.AnyCodable(InstanceIdentity.instanceId),
            "deviceFamily": MindCoreProtocol.AnyCodable(InstanceIdentity.deviceFamily),
        ]
        if let model = InstanceIdentity.modelIdentifier {
            client["modelIdentifier"] = MindCoreProtocol.AnyCodable(model)
        }
        return client
    }
}
