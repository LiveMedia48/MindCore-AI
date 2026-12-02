import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";

export interface SkillDefinition { id: string; name: string; description: string; instructions: string; sourcePath?: string; }

export class SkillRegistry {
  readonly #skills = new Map<string, SkillDefinition>();
  register(skill: SkillDefinition): void {
    if (!/^[a-z0-9][a-z0-9-]{1,63}$/.test(skill.id)) throw new Error(`Invalid skill id: ${skill.id}`);
    if (!skill.instructions.trim()) throw new Error("Skill instructions cannot be empty");
    if (this.#skills.has(skill.id)) throw new Error(`Skill already registered: ${skill.id}`);
    this.#skills.set(skill.id, skill);
  }
  get(id: string): SkillDefinition | undefined { return this.#skills.get(id); }
  list(): SkillDefinition[] { return [...this.#skills.values()]; }
  async loadDirectory(directory: string): Promise<number> {
    const root = resolve(directory);
    const entries = await readdir(root, { withFileTypes: true });
    let loaded = 0;
    for (const entry of entries.filter((item) => item.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
      const file = join(root, entry.name, "SKILL.md");
      let source: string;
      try { source = await readFile(file, "utf8"); }
      catch (error) { if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") continue; throw error; }
      if (Buffer.byteLength(source, "utf8") > 128_000) throw new Error(`Skill file too large: ${file}`);
      this.register(parseSkillMarkdown(entry.name, source, file)); loaded += 1;
    }
    return loaded;
  }
}

export function parseSkillMarkdown(id: string, source: string, sourcePath?: string): SkillDefinition {
  const lines = source.split("\n");
  let name = id;
  let description = "";
  let body = source;
  if (lines[0]?.trim() === "---") {
    const end = lines.indexOf("---", 1);
    if (end < 0) throw new Error(`Unclosed skill frontmatter: ${id}`);
    for (const line of lines.slice(1, end)) {
      const separator = line.indexOf(":");
      if (separator < 0) continue;
      const key = line.slice(0, separator).trim();
      const value = line.slice(separator + 1).trim();
      if (key === "name") name = value;
      if (key === "description") description = value;
    }
    body = lines.slice(end + 1).join("\n").trim();
  }
  if (!body.trim()) throw new Error(`Skill has no instructions: ${id}`);
  return { id, name, description, instructions: body, ...(sourcePath ? { sourcePath } : {}) };
}
