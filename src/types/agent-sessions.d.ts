// Declares extension points for agent session type augmentation.
export type MindCoreAgentSessionSkillSourceAugmentation = never;

declare module "mindcore/plugin-sdk/agent-sessions" {
  interface Skill {
    // MindCore relies on the source identifier returned by skill loaders.
    source: string;
  }
}
