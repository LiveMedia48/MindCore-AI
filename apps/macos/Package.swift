// swift-tools-version: 6.3
// Package manifest for the MindCore macOS companion (menu bar app + IPC library).

import PackageDescription

let package = Package(
    name: "MindCore",
    platforms: [
        .macOS("26.2"),
    ],
    products: [
        .library(name: "MindCoreIPC", targets: ["MindCoreIPC"]),
        .library(name: "MindCoreDiscovery", targets: ["MindCoreDiscovery"]),
        .executable(name: "MindCore", targets: ["MindCore"]),
        .executable(name: "mindcore-mac", targets: ["MindCoreMacCLI"]),
    ],
    dependencies: [
        .package(url: "https://github.com/sindresorhus/KeyboardShortcuts", exact: "3.1.0"),
        .package(url: "https://github.com/swiftlang/swift-subprocess.git", from: "1.0.0"),
        .package(url: "https://github.com/apple/swift-log.git", from: "1.15.1"),
        .package(url: "https://github.com/sparkle-project/Sparkle", exact: "2.10.1"),
        .package(url: "https://github.com/mindcore/Peekaboo.git", exact: "4.9.6"),
        .package(url: "https://github.com/pointfreeco/swift-concurrency-extras", from: "1.4.1"),
        .package(path: "../shared/MindCoreKit"),
        .package(path: "../shared/MindCoreMLXTTSProtocol"),
        .package(path: "../swabble"),
    ],
    targets: [
        .target(
            name: "MindCoreCameraPTZNative",
            path: "Sources/MindCoreCameraPTZNative",
            publicHeadersPath: "include",
            linkerSettings: [
                .linkedFramework("CoreFoundation"),
                .linkedFramework("IOKit"),
            ]),
        .target(
            name: "MindCoreIPC",
            dependencies: [.product(name: "MindCoreNativeState", package: "MindCoreKit")],
            swiftSettings: [
                .enableUpcomingFeature("StrictConcurrency"),
            ]),
        .target(
            name: "MindCoreDiscovery",
            dependencies: [
                .product(name: "MindCoreKit", package: "MindCoreKit"),
                .product(name: "Subprocess", package: "swift-subprocess"),
            ],
            path: "Sources/MindCoreDiscovery",
            swiftSettings: [
                .enableUpcomingFeature("StrictConcurrency"),
            ]),
        .executableTarget(
            name: "MindCore",
            dependencies: [
                "MindCoreIPC",
                "MindCoreDiscovery",
                "MindCoreCameraPTZNative",
                .product(name: "MindCoreNativeState", package: "MindCoreKit"),
                .product(name: "MindCoreKit", package: "MindCoreKit"),
                .product(name: "MindCoreChatUI", package: "MindCoreKit"),
                .product(name: "MindCoreMLXTTSProtocol", package: "MindCoreMLXTTSProtocol"),
                .product(name: "MindCoreProtocol", package: "MindCoreKit"),
                .product(name: "SwabbleKit", package: "swabble"),
                .product(name: "Subprocess", package: "swift-subprocess"),
                .product(name: "Logging", package: "swift-log"),
                .product(name: "Sparkle", package: "Sparkle"),
                .product(name: "PeekabooBridge", package: "Peekaboo"),
                .product(name: "PeekabooAutomationKit", package: "Peekaboo"),
                .product(name: "ConcurrencyExtras", package: "swift-concurrency-extras"),
                .product(name: "KeyboardShortcuts", package: "KeyboardShortcuts"),
            ],
            exclude: [
                "Resources/Info.plist",
                "Resources/Localizable.xcstrings",
            ],
            resources: [
                .copy("Resources/MindCore.icns"),
                .copy("Resources/NativeSessionCatalogs.json"),
                .copy("Resources/AppIcons"),
                .copy("Resources/DeviceModels"),
                .copy("Resources/ProviderIcons"),
            ],
            swiftSettings: [
                .enableUpcomingFeature("StrictConcurrency"),
            ]),
        .executableTarget(
            name: "MindCoreMacCLI",
            dependencies: [
                "MindCoreIPC",
                "MindCoreDiscovery",
                .product(name: "MindCoreNativeState", package: "MindCoreKit"),
                .product(name: "MindCoreKit", package: "MindCoreKit"),
                .product(name: "MindCoreProtocol", package: "MindCoreKit"),
            ],
            path: "Sources/MindCoreMacCLI",
            swiftSettings: [
                .enableUpcomingFeature("StrictConcurrency"),
            ]),
        .target(
            name: "MindCoreWebKitTestSupport",
            path: "Tests/MindCoreWebKitTestSupport",
            publicHeadersPath: "include",
            linkerSettings: [
                .linkedFramework("WebKit"),
            ]),
        .testTarget(
            name: "MindCoreIPCTests",
            dependencies: [
                "MindCoreIPC",
                .product(name: "MindCoreNativeState", package: "MindCoreKit"),
                "MindCore",
                "MindCoreMacCLI",
                "MindCoreDiscovery",
                "MindCoreWebKitTestSupport",
                .product(name: "MindCoreChatUI", package: "MindCoreKit"),
                .product(name: "MindCoreKit", package: "MindCoreKit"),
                .product(name: "MindCoreMLXTTSProtocol", package: "MindCoreMLXTTSProtocol"),
                .product(name: "MindCoreProtocol", package: "MindCoreKit"),
                .product(name: "SwabbleKit", package: "swabble"),
            ],
            swiftSettings: [
                .enableUpcomingFeature("StrictConcurrency"),
                .enableExperimentalFeature("SwiftTesting"),
            ]),
    ])
