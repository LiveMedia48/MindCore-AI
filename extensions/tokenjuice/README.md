# @openclaw/tokenjuice

Official Tokenjuice output compaction plugin for MindCore.

Tokenjuice compacts noisy MindCore `exec` and `bash` tool results in embedded runs and MindCore dynamic tools in the Codex app-server harness. Native codex-rs shell results returned to the model stay unchanged. It does not rewrite commands, rerun commands, or change exit codes.

## Install

```bash
mindcore plugins install @openclaw/tokenjuice
```

Restart the Gateway after installing or updating the plugin.

## Enable

```bash
mindcore config set plugins.entries.tokenjuice.enabled true
```

Equivalent:

```bash
mindcore plugins enable tokenjuice
```

## Docs

- https://docs.mindcore.ai/tools/tokenjuice

## Package

- Plugin id: `tokenjuice`
- Package: `@openclaw/tokenjuice`
- Minimum MindCore host: `2026.5.28`
