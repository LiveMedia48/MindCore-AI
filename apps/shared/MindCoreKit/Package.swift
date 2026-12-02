// swift-tools-version: 6.3

import Foundation
import PackageDescription

// Native transport is an explicit build opt-in; ordinary app builds need no XCFramework.
let nativeIrohEnabled = ProcessInfo.processInfo.environment["MINDCORE_IROH_NATIVE"] == "1"
let nativePackages: [Package.Dependency] = nativeIrohEnabled
    ? [.package(path: "../../../crates/mindcore-iroh-ffi")] : []
let nativeDependencies: [Target.Dependency] = nativeIrohEnabled
    ? [.product(
        name: "MindCoreIroh",
        package: "mindcore-iroh-ffi",
        condition: .when(platforms: [.iOS, .macOS]))] : []
let nativeSettings: [SwiftSetting] = nativeIrohEnabled
    ? [.define("MINDCORE_IROH_NATIVE", .when(platforms: [.iOS, .macOS]))] : []

let package = Package(
    name: "MindCoreKit",
    platforms: [
        .iOS(.v18),
        .macOS(.v15),
        .watchOS(.v11),
    ],
    products: [
        .library(name: "MindCoreProtocol", targets: ["MindCoreProtocol"]),
        .library(name: "MindCoreNativeState", targets: ["MindCoreNativeState"]),
        .library(name: "MindCoreKit", targets: ["MindCoreKit"]),
        .library(name: "MindCoreChatUI", targets: ["MindCoreChatUI"]),
    ],
    traits: [
        .trait(name: "Talk", description: "ElevenLabs cloud TTS / talk support"),
        .default(enabledTraits: ["Talk"]),
    ],
    dependencies: nativePackages + [
        .package(url: "https://github.com/steipete/ElevenLabsKit", exact: "0.1.3"),
        .package(url: "https://github.com/groue/GRDB.swift.git", exact: "7.12.0"),
        .package(url: "https://github.com/mgriebling/SwiftMath", exact: "1.7.3"),
        .package(url: "https://github.com/swiftlang/swift-markdown", exact: "0.9.0"),
    ],
    targets: [
        .target(
            name: "MindCoreProtocol",
            path: "Sources/MindCoreProtocol",
            swiftSettings: [
                .enableUpcomingFeature("StrictConcurrency"),
            ],
            plugins: ["GenerateGatewayProtocol"]),
        .plugin(
            name: "GenerateGatewayProtocol",
            capability: .buildTool()),
        .target(
            name: "MindCoreNativeState",
            path: "Sources/MindCoreNativeState",
            swiftSettings: [
                .enableUpcomingFeature("StrictConcurrency"),
            ]),
        .target(
            name: "MindCoreKit",
            dependencies: nativeDependencies + [
                "MindCoreNativeState",
                "MindCoreProtocol",
                .product(
                    name: "ElevenLabsKit",
                    package: "ElevenLabsKit",
                    condition: .when(platforms: [.iOS, .macOS], traits: ["Talk"])),
            ],
            path: "Sources/MindCoreKit",
            resources: [
                .process("Resources"),
            ],
            swiftSettings: nativeSettings + [
                .enableUpcomingFeature("StrictConcurrency"),
            ]),
        .target(
            name: "MindCoreChatUI",
            dependencies: [
                "MindCoreKit",
                "MindCoreProtocol",
                .product(name: "GRDB", package: "GRDB.swift"),
                .product(name: "Markdown", package: "swift-markdown"),
                .product(name: "SwiftMath", package: "SwiftMath"),
            ],
            path: "Sources/MindCoreChatUI",
            resources: [
                .copy("Resources/Mermaid"),
                .process("Resources/ChatIcons.xcassets"),
            ],
            swiftSettings: [
                .enableUpcomingFeature("StrictConcurrency"),
            ]),
        .testTarget(
            name: "MindCoreKitTests",
            dependencies: nativeDependencies + [
                "MindCoreKit",
                "MindCoreChatUI",
                "MindCoreProtocol",
                .product(name: "GRDB", package: "GRDB.swift"),
            ],
            path: "Tests/MindCoreKitTests",
            resources: [.copy("Fixtures")],
            swiftSettings: nativeSettings + [
                .enableUpcomingFeature("StrictConcurrency"),
                .enableExperimentalFeature("SwiftTesting"),
            ]),
        .testTarget(
            name: "MindCoreNativeStateTests",
            dependencies: ["MindCoreNativeState"],
            path: "Tests/MindCoreNativeStateTests",
            resources: [.copy("Fixtures")],
            swiftSettings: [
                .enableUpcomingFeature("StrictConcurrency"),
                .enableExperimentalFeature("SwiftTesting"),
            ]),
    ])
