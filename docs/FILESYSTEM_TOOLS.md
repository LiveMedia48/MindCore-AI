# Workspace Filesystem Tools

Interactive MindCore chat registers four workspace-scoped tools:

- `fs.list_directory` — list directory entries.
- `fs.read_file` — read UTF-8 text files up to the configured byte limit.
- `fs.write_file` — write a UTF-8 text file (requires approval).
- `fs.delete_file` — delete a regular file (requires approval).

The workspace root is `MINDCORE_WORKSPACE`, defaulting to the current working directory. All paths supplied by the model must be relative to that root. The tools reject path traversal and paths resolving outside the workspace. Symbolic links that resolve outside the workspace are rejected; file deletion rejects a symbolic-link target.

Writes are limited to 2 MB per tool call and files are created with restrictive permissions where supported. Reads are limited to 1 MB by default. This is a workspace boundary, not a complete OS sandbox: a process running as the same user may still access other files. Do not run MindCore with elevated privileges, and keep secrets outside the workspace.
