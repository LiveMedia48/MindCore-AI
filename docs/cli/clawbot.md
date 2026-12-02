---
summary: "CLI reference for `mindcore clawbot` (legacy alias namespace)"
read_when:
  - You maintain older scripts using `mindcore clawbot ...`
  - You need migration guidance to current commands
title: "Clawbot"
---

# `mindcore clawbot`

Legacy alias namespace kept for backward compatibility. It registers the same QR command as the top-level CLI, so `mindcore clawbot qr` accepts every [`mindcore qr`](/cli/qr) flag. No removal is scheduled; prefer the top-level commands in new scripts.

## Migration

Prefer the modern top-level command:

- `mindcore clawbot qr` -> `mindcore qr`

## Related

- [CLI reference](/cli)
