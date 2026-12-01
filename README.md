# MindCore AI

**Independent, self-hostable AI agent platform — built from the ground up.**

MindCore AI is designed to combine a capable agent runtime, durable memory, multi-agent orchestration, secure tools, automation, integrations, and multimodal workflows in one modular platform. OpenClaw and other open-source projects a<div align="center">

# 🧠 MindCore AI

**Your own AI agent platform. Self-hosted, modular, and yours to control.**

Run an AI agent on your own machine — with durable memory, multi-agent orchestration, secure tools, and automation, all in one modular platform.

[![License: MIT](https://img.shields.io/badge/License-MIT-22c55e?style=flat-square)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-22+-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org)
[![pnpm](https://img.shields.io/badge/pnpm-10+-f69220?style=flat-square&logo=pnpm&logoColor=white)](https://pnpm.io)
[![Status](https://img.shields.io/badge/status-early%20alpha-f59e0b?style=flat-square)](#-status)

[Quick Start](#-quick-start) · [What Works](#-what-works-today) · [Design Principles](#-design-principles) · [Roadmap](#-roadmap)

</div>

---

## ✨ Why MindCore AI

<table>
<tr>
<td width="50%">

**🔒 Self-hosted by default**
No account, no proprietary API, no vendor lock-in. Your data, keys, and memory stay on your hardware.

**🔌 Model-neutral**
Swap OpenAI, local models, or any OpenAI-compatible endpoint without changing anything else.

</td>
<td width="50%">

**🧩 Modular**
Providers, tools, memory, and orchestration are separate, replaceable pieces.

**🛡️ Secure by design**
Approval gates for sensitive tools, allowlists, and auditable execution.

</td>
</tr>
</table>

> **Built from the ground up** — every component is independently designed and implemented.

---

## 📊 Status

> ⚠️ **Early alpha** — the foundation is working. Not yet production-ready.

| Area | State |
|------|:-----:|
| Agent runtime & streaming | ✅ |
| Memory & sessions | ✅ |
| Tool registry & policies | ✅ |
| Local HTTP gateway | ✅ |
| Multi-agent orchestration | 🟡 Bounded |
| Channels & MCP | ⏳ Planned |
| Vector memory & voice | ⏳ Planned |

---

## 🚀 Quick Start

**Requirements:** Node.js 22+ and pnpm 10+

```bash
# 1. Install dependencies
pnpm install

# 2. Set your provider key (never commit this)
export OPENAI_API_KEY=your-provider-key

# 3. Build and test
pnpm build
pnpm test

# 4. Run
pnpm dev doctor    # health check
pnpm dev chat      # interactive CLI
pnpm dev gateway   # optional local HTTP APIre research references; this repository is not a fork or rebrand.

## Current status

**Early alpha — foundation implementation in progress.** The repository currently includes a model-neutral agent loop with token streaming, bounded multi-agent task delegation, approval-gated specialist handoffs, a schema-validated tool registry, an OpenAI-compatible provider adapter with SSE and streamed tool-call assembly, an OpenAI-compatible HTTP gateway with streaming chat completions, local JSONL session persistence, persistent user-controlled memory, runtime configuration validation, an event bus, tool allowlist/denylist policies, approval gates for sensitive tools, a plugin lifecycle manager, Markdown skill discovery, a checkpointed workflow engine with human-approval gates, and interactive CLI chat, doctor, and memory commands.

These are foundation components, not a claim that the full target platform is complete. Recursive/hierarchical multi-agent workflows, browser automation, semantic/vector memory retrieval, channels, MCP, voice, and companion clients remain planned work.

## Quick start

Requirements: Node.js 22+ and pnpm 10+.

```bash
pnpm install
# Set your provider key in the shell environment; never commit it.
export OPENAI_API_KEY=your-provider-key
pnpm build
pnpm test
pnpm dev doctor
pnpm dev chat
# Optional local HTTP API:
pnpm dev gateway
```

The CLI reads `MINDCORE_BASE_URL`, `MINDCORE_MODEL`, and the environment variable named by `MINDCORE_API_KEY_ENV` (default: `OPENAI_API_KEY`). Local OpenAI-compatible endpoints may omit an API key. The optional HTTP gateway binds to loopback by default and exposes an OpenAI-compatible `/v1/chat/completions` endpoint. Remote binding requires explicit opt-in and a bearer token. `.env.example` is documentation only; no dotenv loader is bundled yet.

## Design principles
- Self-hostable; no proprietary MindCore API or mandatory MindCore account.
- Use the operator’s own hosted or local model provider.
- Secure defaults, least privilege, explicit approval for sensitive actions, and auditable execution.
- Modular providers, tools, storage, orchestration, and user interfaces.
- Cross-platform goals: Windows, Linux, macOS, Android, and iOS clients where technically supported.
- No upstream code is copied without compatibility, security, and license review.

## Architecture and roadmap
- [Architecture research and delivery roadmap](docs/ARCHITECTURE_RESEARCH_AND_ROADMAP.md)
- [Security model and current limitations](docs/SECURITY_MODEL.md)

## License

MindCore-authored code is licensed under the MIT License. Third-party components, when adopted, retain their own licenses and required notices.

Copyright (c) 2026 Live Media 48.
