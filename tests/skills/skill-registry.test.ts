import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { SkillRegistry, parseSkillMarkdown } from "../../src/skills/skill-registry.js";

let directory = "";
afterEach(async () => { if (directory) await rm(directory, { recursive: true, force: true }); });

describe("SkillRegistry", () => {
  it("parses frontmatter and instruction body", () => {
    const skill = parseSkillMarkdown("summarize", "---\\nname: Summarize\\ndescription: Summarize a document\\n---\\nUse concise bullet points.");
    expect(skill).toMatchObject({ id: "summarize", name: "Summarize", description: "Summarize a document", instructions: "Use concise bullet points." });
  });
  it("loads SKILL.md files from child directories", async () => {
    directory = await mkdtemp(join(tmpdir(), "mindcore-skills-"));
    await mkdir(join(directory, "hello-world"));
    await writeFile(join(directory, "hello-world", "SKILL.md"), "---\\nname: Hello\\ndescription: Test skill\\n---\\nSay hello.");
    const registry = new SkillRegistry();
    expect(await registry.loadDirectory(directory)).toBe(1);
    expect(registry.get("hello-world")?.instructions).toBe("Say hello.");
  });
});
