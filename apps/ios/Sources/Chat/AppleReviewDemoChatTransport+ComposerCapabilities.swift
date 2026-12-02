import MindCoreChatUI

extension LocalFixtureChatTransport {
    var supportsComposerCapabilities: Bool {
        true
    }

    func loadComposerCapabilityCatalog(
        sessionKey _: String,
        agentID _: String?) async -> MindCoreChatComposerCapabilityCatalog
    {
        MindCoreChatComposerCapabilityCatalog(
            sessionSettingsAvailable: true,
            modelMutationAvailable: ScreenshotFixtureMode.modelSignInScenario != "read-only",
            effortMutationAvailable: true,
            verboseMutationAvailable: true,
            webSearchBaseEnabled: true,
            webSearchAvailable: true,
            skills: [
                MindCoreChatComposerSkill(
                    key: "autoreview",
                    name: "Auto Review",
                    description: "Review a change before it lands.",
                    baseEnabled: true,
                    missingDependencies: false,
                    blocked: false),
                MindCoreChatComposerSkill(
                    key: "release",
                    name: "Release MindCore",
                    description: "Cut, check, and publish a release.",
                    baseEnabled: true,
                    missingDependencies: false,
                    blocked: false),
                MindCoreChatComposerSkill(
                    key: "disabled-fixture",
                    name: "Disabled Skill",
                    baseEnabled: false,
                    missingDependencies: false,
                    blocked: false),
            ],
            connectors: [
                MindCoreChatComposerConnector(
                    name: "GitHub",
                    baseEnabled: true,
                    tools: [
                        MindCoreChatComposerTool(
                            name: "search_code",
                            label: "Search code",
                            description: "Find code across the repositories you can read."),
                        MindCoreChatComposerTool(
                            name: "create_issue",
                            label: "Create issue",
                            description: "Open an issue with a title and a body."),
                    ]),
                MindCoreChatComposerConnector(
                    name: "Linear",
                    baseEnabled: true,
                    tools: [
                        MindCoreChatComposerTool(name: "search_issues", label: "Search issues"),
                    ]),
            ],
            skillsAvailable: true,
            connectorsAvailable: true,
            toolAccessAvailable: true,
            permissionMutationAvailable: true,
            toolOverrideMutationAvailable: true,
            canSelectFullPermission: true)
    }
}
