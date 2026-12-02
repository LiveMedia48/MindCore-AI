// swift-tools-version: 6.3
// Isolated MLX TTS helper package. Keep this out of apps/macos/Package.swift so
// normal macOS app tests do not compile the full MLX audio stack.

import PackageDescription

let package = Package(
    name: "MindCoreMLXTTS",
    platforms: [
        .macOS(.v15),
    ],
    products: [
        .executable(name: "mindcore-mlx-tts", targets: ["MindCoreMLXTTSHelper"]),
    ],
    dependencies: [
        .package(
            url: "https://github.com/Blaizzy/mlx-audio-swift",
            revision: "d60236dee82de1173fc20757dad82a5116db1ddf"),
        .package(path: "../shared/MindCoreMLXTTSProtocol"),
    ],
    targets: [
        .target(
            name: "MindCoreMLXTTSRuntime",
            dependencies: [
                .product(name: "MLXAudioCore", package: "mlx-audio-swift"),
                .product(name: "MLXAudioTTS", package: "mlx-audio-swift"),
                .product(name: "MindCoreMLXTTSProtocol", package: "MindCoreMLXTTSProtocol"),
            ],
            swiftSettings: [
                .enableUpcomingFeature("StrictConcurrency"),
            ]),
        .executableTarget(
            name: "MindCoreMLXTTSHelper",
            dependencies: [
                "MindCoreMLXTTSRuntime",
                .product(name: "MindCoreMLXTTSProtocol", package: "MindCoreMLXTTSProtocol"),
            ],
            swiftSettings: [
                .enableUpcomingFeature("StrictConcurrency"),
            ]),
        .testTarget(
            name: "MindCoreMLXTTSRuntimeTests",
            dependencies: [
                "MindCoreMLXTTSRuntime",
                .product(name: "MindCoreMLXTTSProtocol", package: "MindCoreMLXTTSProtocol"),
            ],
            swiftSettings: [
                .enableUpcomingFeature("StrictConcurrency"),
            ]),
    ])
