// swift-tools-version: 6.3

import PackageDescription

let package = Package(
    name: "MindCoreMLXTTSProtocol",
    platforms: [
        .macOS(.v15),
    ],
    products: [
        .library(name: "MindCoreMLXTTSProtocol", targets: ["MindCoreMLXTTSProtocol"]),
    ],
    targets: [
        .target(name: "MindCoreMLXTTSProtocol"),
        .testTarget(
            name: "MindCoreMLXTTSProtocolTests",
            dependencies: ["MindCoreMLXTTSProtocol"]),
    ])
