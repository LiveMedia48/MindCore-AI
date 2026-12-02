// swift-tools-version: 6.3

import PackageDescription

/// Build scripts/build-apple.sh first. The binary is intentionally not checked in;
/// a missing artifact is a build prerequisite, never a transport fallback.
let package = Package(
    name: "MindCoreIroh",
    platforms: [.macOS(.v15), .iOS(.v18)],
    products: [
        .library(name: "MindCoreIroh", targets: ["MindCoreIroh"]),
    ],
    targets: [
        .binaryTarget(
            name: "MindCoreIrohFFI",
            path: "dist/apple/MindCoreIrohFFI.xcframework"),
        .target(
            name: "MindCoreIroh",
            dependencies: ["MindCoreIrohFFI"],
            path: "generated",
            exclude: ["ai", "MindCoreIrohFFI.h", "MindCoreIrohFFI.modulemap"],
            sources: ["MindCoreIroh.swift"],
            linkerSettings: [
                .linkedFramework("Security"),
                .linkedFramework("SystemConfiguration"),
                .linkedFramework("Network"),
                .linkedFramework("CoreWLAN", .when(platforms: [.macOS])),
            ]),
        .testTarget(
            name: "MindCoreIrohTests",
            dependencies: ["MindCoreIroh"],
            path: "swift-tests"),
    ])
