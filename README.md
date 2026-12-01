<div align="center">

<img src="https://img.shields.io/badge/🧠-MindCore%20AI-6d28d9?style=for-the-badge" alt="MindCore AI" height="40">

**Your own AI agent platform. Self-hosted, modular, and yours to control.**

Run an AI agent on your own machine — with durable memory, multi-agent orchestration, secure tools, and automation, all in one modular platform.

[![License: MIT](https://img.shields.io/badge/License-MIT-22c55e?style=flat-square)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-22+-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org)
[![pnpm](https://img.shields.io/badge/pnpm-10+-f69220?style=flat-square&logo=pnpm&logoColor=white)](https://pnpm.io)
[![Status](https://img.shields.io/badge/status-early%20alpha-f59e0b?style=flat-square)](#-status)

[Quick Start](#-quick-start) · [What Works](#-what-works-today) · [Roadmap](#-roadmap) · [Design Principles](#-design-principles)

</div>

---

## ✨ Why MindCore AI

<table>
<tr>
<td width="50%" valign="top">

### 🔒 Self-hosted
No account, no proprietary API, no vendor lock-in. Your data, keys, and memory stay on your hardware.

### 🔌 Model-neutral
Swap OpenAI, local models, or any OpenAI-compatible endpoint — no other changes needed.

</td>
<td width="50%" valign="top">

### 🧩 Modular
Providers, tools, memory, and orchestration are separate, replaceable pieces.

### 🛡️ Secure by design
Approval gates for sensitive tools, allowlists, and auditable execution.

</td>
</tr>
</table>

> **Built from the ground up** — every component is independently designed and implemented.

---

## 📊 Status

> ⚠️ **Early alpha** — the foundation is working, but not yet production-ready.

| Area | State |
|------|:-----:|
| Agent runtime & token streaming | ✅ |
| Memory & session persistence | ✅ |
| Tool registry & policies | ✅ |
| Local HTTP gateway | ✅ |
| Multi-agent orchestration | 🟡 Bounded |
| Channels (WhatsApp, Slack, …) | ⏳ Planned |
| Vector memory & voice | ⏳ Planned |

---

## 🚀 Quick Start

Follow these steps in order. Each step tells you what it does and what you should see.

### Step 0 — Prerequisites

Before you start, make sure you have:

| Requirement | Check with | Expected output |
|-------------|-----------|-----------------|
| **Node.js 22+** | `node --version` | `v22.x.x` or higher |
| **pnpm 10+** | `pnpm --version` | `10.x.x` or higher |
| **An API key** | — | From OpenAI, or a local model endpoint (optional for local) |

> 💡 Don't have pnpm? Install it: `npm install -g pnpm`

### Step 1 — Get the code

```bash
git clone https://github.com/LiveMedia48/MindCore-AI.git
cd MindCore-AI
