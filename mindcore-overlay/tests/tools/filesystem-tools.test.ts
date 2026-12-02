import { mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ToolPolicy } from "../../src/core/tool-policy.js";
import { ToolRegistry } from "../../src/core/tool-registry.js";
import { createFileSystemTools } from "../../src/tools/filesystem-tools.js";

const directories: string[] = [];
afterEach(async () => { await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))); });

async function setup() {
  const root = await mkdtemp(join(tmpdir(), "mindcore-fs-"));
  directories.push(root);
  const registry = new ToolRegistry(new ToolPolicy({ requireApprovalForAll: false }));
  for (const tool of await createFileSystemTools({ workspaceRoot: root })) registry.register(tool);
  return { root, registry };
}

describe("workspace filesystem tools", () => {
  it("lists and reads files within the workspace", async () => {
    const { root, registry } = await setup();
    await writeFile(join(root, "hello.txt"), "Hello workspace");
    await expect(registry.execute("fs.read_file", { path: "hello.txt" }, { sessionId: "fs-test" })).resolves.toBe("Hello workspace");
    const listing = await registry.execute("fs.list_directory", { path: "." }, { sessionId: "fs-test" });
    expect(listing).toContain("hello.txt");
  });

  it("blocks path traversal and absolute paths", async () => {
    const { registry } = await setup();
    await expect(registry.execute("fs.read_file", { path: "../outside.txt" }, { sessionId: "fs-test" })).rejects.toThrow(/outside/);
    await expect(registry.execute("fs.write_file", { path: "/tmp/outside.txt", content: "no" }, { sessionId: "fs-test", authorizeTool: async () => true })).rejects.toThrow(/workspace-relative/);
  });

  it("requires approval for write and delete tools", async () => {
    const { root } = await setup();
    const registry = new ToolRegistry(new ToolPolicy({ requireApprovalForAll: false }));
    for (const tool of await createFileSystemTools({ workspaceRoot: root })) registry.register(tool);
    const guarded = new ToolRegistry(new ToolPolicy({ requireApprovalForAll: true }));
    for (const tool of await createFileSystemTools({ workspaceRoot: root })) guarded.register(tool);
    await expect(guarded.execute("fs.write_file", { path: "new.txt", content: "data" }, { sessionId: "fs-test" })).rejects.toThrow(/requires explicit approval/);
    await expect(guarded.execute("fs.write_file", { path: "new.txt", content: "data" }, { sessionId: "fs-test", authorizeTool: async () => true })).resolves.toContain("Wrote");
    await expect(readFile(join(root, "new.txt"), "utf8")).resolves.toBe("data");
  });

  it("deletes only approved regular files inside the workspace", async () => {
    const { root, registry } = await setup();
    await writeFile(join(root, "remove.txt"), "remove me");
    await expect(registry.execute("fs.delete_file", { path: "remove.txt" }, { sessionId: "fs-test", authorizeTool: async () => true })).resolves.toContain("Deleted");
    await expect(readFile(join(root, "remove.txt"), "utf8")).rejects.toThrow();
  });

  it("does not create directories through an external symlink", async () => {
    const { root, registry } = await setup();
    const outside = await mkdtemp(join(tmpdir(), "mindcore-outside-"));
    directories.push(outside);
    await symlink(outside, join(root, "linked"));
    await expect(registry.execute("fs.write_file", { path: "linked/newdir/file.txt", content: "no" }, { sessionId: "fs-test", authorizeTool: async () => true })).rejects.toThrow(/symbolic link/);
    await expect(readFile(join(outside, "newdir", "file.txt"), "utf8")).rejects.toThrow();
  });

  it("blocks symlinks that point outside the workspace", async () => {
    const { root, registry } = await setup();
    const outside = join(root, "..", "mindcore-outside-test.txt");
    await writeFile(outside, "secret");
    try {
      await symlink(outside, join(root, "escape.txt"));
      await expect(registry.execute("fs.read_file", { path: "escape.txt" }, { sessionId: "fs-test" })).rejects.toThrow();
    } finally {
      await rm(outside, { force: true });
    }
  });
});
