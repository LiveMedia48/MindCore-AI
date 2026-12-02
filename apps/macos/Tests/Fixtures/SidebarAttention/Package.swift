// swift-tools-version: 6.3
import PackageDescription

let package = Package(
    name: "SidebarAttentionFixture",
    platforms: [.macOS(.v15)],
    dependencies: [.package(path: "../../../../shared/MindCoreKit")],
    targets: [.executableTarget(
        name: "SidebarAttentionFixture",
        dependencies: [.product(name: "MindCoreChatUI", package: "MindCoreKit")],
        path: ".",
        exclude: ["README.md"],
        sources: ["Fixture.swift"])])
