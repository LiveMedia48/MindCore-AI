import { lstat, mkdir, readFile, readdir, realpath, stat, unlink, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { z } from "zod";
import type { ToolDefinition } from "../core/types.js";

export interface FileSystemToolsOptions {
  workspaceRoot: string;
  maxReadBytes?: number;
}

function assertWithin(root: string, target: string): void {
  const rel = relative(root, target);
  if (rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) throw new Error("Path is outside the configured workspace");
}

export async function createFileSystemTools(options: FileSystemToolsOptions): Promise<ToolDefinition<unknown>[]> {
  const root = await realpath(resolve(options.workspaceRoot));
  const maxReadBytes = options.maxReadBytes ?? 1_048_576;
  if (!Number.isInteger(maxReadBytes) || maxReadBytes < 1024 || maxReadBytes > 16 * 1024 * 1024) throw new Error("maxReadBytes must be between 1024 and 16777216");

  const resolveExisting = async (input: string): Promise<string> => {
    if (isAbsolute(input)) throw new Error("Use a workspace-relative path");
    const candidate = resolve(root, input);
    assertWithin(root, candidate);
    const actual = await realpath(candidate);
    assertWithin(root, actual);
    return actual;
  };

  const ensureSafeParent = async (parentPath: string): Promise<void> => {
    const rel = relative(root, parentPath);
    let current = root;
    for (const part of rel.split(sep).filter(Boolean)) {
      current = resolve(current, part);
      assertWithin(root, current);
      try {
        const details = await lstat(current);
        if (details.isSymbolicLink() || !details.isDirectory()) throw new Error("Workspace path contains a symbolic link or non-directory component");
        assertWithin(root, await realpath(current));
      } catch (error) {
        if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") {
          await mkdir(current, { mode: 0o700 });
        } else {
          throw error;
        }
      }
    }
  };

  const readFileTool: ToolDefinition<{ path: string }> = {
    name: "fs.read_file",
    description: "Read a UTF-8 text file inside the configured workspace.",
    inputSchema: z.object({ path: z.string().min(1).max(1024) }).strict(),
    execute: async ({ path }, context) => {
      if (context.signal?.aborted) throw context.signal.reason ?? new Error("File read aborted");
      const target = await resolveExisting(path);
      const details = await stat(target);
      if (!details.isFile()) throw new Error("Path is not a regular file");
      if (details.size > maxReadBytes) throw new Error(`File exceeds the ${maxReadBytes}-byte read limit`);
      const content = await readFile(target, "utf8");
      if (context.signal?.aborted) throw context.signal.reason ?? new Error("File read aborted");
      return content;
    }
  };

  const listDirectoryTool: ToolDefinition<{ path: string }> = {
    name: "fs.list_directory",
    description: "List entries in a directory inside the configured workspace.",
    inputSchema: z.object({ path: z.string().max(1024).default(".") }).strict(),
    execute: async ({ path }) => {
      const target = await resolveExisting(path);
      const details = await stat(target);
      if (!details.isDirectory()) throw new Error("Path is not a directory");
      const entries = await readdir(target, { withFileTypes: true });
      return JSON.stringify(entries.map((entry) => ({ name: entry.name, type: entry.isDirectory() ? "directory" : entry.isFile() ? "file" : "other" })));
    }
  };

  const writeFileTool: ToolDefinition<{ path: string; content: string }> = {
    name: "fs.write_file",
    description: "Write UTF-8 text to a workspace-relative file. Requires explicit user approval.",
    requiresApproval: true,
    inputSchema: z.object({ path: z.string().min(1).max(1024), content: z.string().max(2_000_000) }).strict(),
    execute: async ({ path, content }) => {
      if (isAbsolute(path)) throw new Error("Use a workspace-relative path");
      const target = resolve(root, path);
      assertWithin(root, target);
      await ensureSafeParent(dirname(target));
      const parent = await realpath(dirname(target));
      assertWithin(root, parent);
      try {
        const existing = await lstat(target);
        if (existing.isSymbolicLink() || !existing.isFile()) throw new Error("Target must be a regular file, not a symbolic link or directory");
        assertWithin(root, await realpath(target));
      } catch (error) {
        if (!(typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT")) throw error;
      }
      await writeFile(target, content, { encoding: "utf8", mode: 0o600 });
      return `Wrote ${Buffer.byteLength(content, "utf8")} bytes to ${path}`;
    }
  };

  const deleteFileTool: ToolDefinition<{ path: string }> = {
    name: "fs.delete_file",
    description: "Delete a regular file inside the workspace. Requires explicit user approval.",
    requiresApproval: true,
    inputSchema: z.object({ path: z.string().min(1).max(1024) }).strict(),
    execute: async ({ path }) => {
      if (isAbsolute(path)) throw new Error("Use a workspace-relative path");
      const candidate = resolve(root, path);
      assertWithin(root, candidate);
      const details = await lstat(candidate);
      if (details.isSymbolicLink() || !details.isFile()) throw new Error("Only regular files can be deleted");
      const target = await realpath(candidate);
      assertWithin(root, target);
      await unlink(target);
      return `Deleted ${path}`;
    }
  };

  return [readFileTool, listDirectoryTool, writeFileTool, deleteFileTool] as ToolDefinition<unknown>[];
}
