<div align="center">

# 🧠 MindCore AI

**Your own AI agent platform. Self-hosted, modular, and yours to control.**

Run an AI agent on your own machine — with durable memory, multi-agent orchestration, secure tools, and automation, all in one modular platform.

[![License: MIT](https://img.shields.io/badge/License-MIT-22c55e?style=flat-square)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-22+-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org)
[![pnpm](https://img.shields.io/badge/pnpm-10+-f69220?style=flat-square&logo=pnpm&logoColor=white)](https://pnpm.io)
[![Status](https://img.shields.io/badge/status-early%20alpha-f59e0b?style=flat-square)](#-status)

[Quick Start](#-quick-start) · [What Works](#-what-works-today) · [Roadmap](#-roadmap) · [Design Principles](#-design-principles)

</div>

---

## 🔗 Upstream source integration

The complete OpenClaw repository is pinned at `vendor/openclaw` as a Git submodule.
This preserves the upstream source and its own Git history without silently mixing
upstream files into MindCore's independently maintained runtime.

Clone with `--recurse-submodules` (as shown above), or initialize it after cloning:

```bash
git submodule update --init --recursive
```

Pinned upstream: [openclaw/openclaw](https://github.com/openclaw/openclaw)
The submodule records a specific upstream commit; updates are deliberate and reviewable.
MindCore's own modules remain in the repository root and are not overwritten by upstream
changes. Before adapting or copying individual components into MindCore runtime paths,
review their dependencies, platform requirements, security boundaries, and license notices.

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
| OpenAI-compatible model adapter & token streaming | ✅ |
| Interactive CLI chat & durable sessions | ✅ |
| OpenAI-compatible HTTP gateway & SSE responses | ✅ |
| Keyword memory & optional vector semantic retrieval | ✅ |
| Hybrid keyword/semantic memory context injection | 🟡 Initial rank fusion |
| Tool registry, policies, approval gates & timeouts | ✅ |
| Workspace filesystem tools | 🟡 Approval-gated; not an OS sandbox |
| MCP stdio client & tool bridge | 🟡 Initial client integration |
| Skills discovery & plugin lifecycle | 🟡 Library-level |
| Graph workflows & persistent checkpoints | 🟡 Library-level |
| Bounded multi-agent delegation & specialist handoffs | 🟡 Initial |
| Telegram polling + signed webhook channels | 🟡 Initial adapters |
| Persistent scheduled automation | 🟡 CLI + library |
| Self-hosted web control UI, session & tool approvals | 🟡 Initial |
| Local Chromium CDP browser automation (approval-gated) | 🟡 Initial |
| Voice/video & device nodes | ⏳ Planned
---

## 🚀 Quick Start

**Copy-paste each block in order. Don't skip steps.**

### 1️⃣ Install prerequisites

Check what you have:

```bash
node --version
pnpm --version
git --version
```

**Expected:**
- `node --version` → `v22.x.x` or higher
- `pnpm --version` → `10.x.x` or higher
- `git --version` → `git version 2.x.x`

**If something is missing:**

```bash
# Install pnpm (requires Node.js first)
npm install -g pnpm

# Node.js missing? Download from https://nodejs.org (choose v22 LTS)
```

### 2️⃣ Clone the repository

```bash
git clone --recurse-submodules https://github.com/LiveMedia48/MindCore-AI.git
cd MindCore-AI
```

**What you should see:** `Cloning into 'MindCore-AI'... done.` and your prompt now shows `MindCore-AI`.

### 3️⃣ Install dependencies

```bash
pnpm install
```

**What you should see:** A progress list ending with `Done in Xs`. No errors.

### 4️⃣ Run the advanced setup wizard (recommended)

```bash
pnpm dev setup
```

The wizard configures your OpenAI-compatible endpoint, model ID, data directory, agent turn limit, tool timeout, and tool-approval default. It saves a validated profile to `.mindcore/config.json` (or `MINDCORE_CONFIG` if set). The file is written with owner-only permissions where supported.

**API keys are never entered into or saved by the wizard.** Set the environment variable name you chose in your shell, for example:

```bash
export OPENAI_API_KEY=your-key-here
```

Environment variables such as `MINDCORE_BASE_URL` and `MINDCORE_MODEL` override the saved profile.

### 5️⃣ Set your API key

**For OpenAI:**

```bash
export OPENAI_API_KEY=sk-your-key-here
```

**For a local model (Ollama / LM Studio — no key needed):**

```bash
export MINDCORE_BASE_URL=http://localhost:11434/v1
export MINDCORE_MODEL=llama3.1
```

> 🔒 The key lives only in your shell session. It is never written to disk.

### 6️⃣ Build the project

```bash
pnpm build
```

**What you should see:** Compiled output, ending with a success message and exit code 0.

### 7️⃣ Run the tests

```bash
pnpm test
```

**What you should see:** Test results with `passed` and no `failed`.

### 8️⃣ Health check

```bash
pnpm dev doctor
```

**What you should see:** `MindCore configuration: PASS`, Node.js version, provider endpoint/model, key-presence status, workspace path, and gateway remote-access state. This validates local configuration without contacting the provider.

To test the actual endpoint, model, and API key with a short completion request:

```bash
pnpm dev doctor --provider
```

This sends one test prompt to your configured provider and reports `Provider connectivity: PASS` or `FAIL`. It may incur a small provider charge.

**If a check fails**, fix the reported setting, then rerun the appropriate doctor command.

### 9️⃣ Start chatting 🎉

```bash
pnpm dev chat
```

**What you should see:** An interactive prompt. Type:

```
Hello, what can you do?
```

A streaming reply appears token by token. **This means MindCore is working.** Type `exit` or press `Ctrl+C` to quit.

### 🔟 (Optional) Start the local HTTP API

```bash
pnpm dev gateway
```

**What you should see:** `MindCore Gateway listening on http://127.0.0.1:3333` plus the local `Control UI: http://localhost:3333` address (loopback only).

Open [http://127.0.0.1:3333](http://127.0.0.1:3333) in your browser for the local control UI. It supports connecting with a gateway token, streaming/stopping chats, loading/deleting saved sessions, and approving sensitive tool calls. The token remains in the page's memory and is not saved by the UI.

**Test it** in a second terminal:

```bash
curl http://127.0.0.1:3333/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{
    "model": "gpt-4o-mini",
    "messages": [{"role": "user", "content": "Say hello"}]
  }'
```

**What you should see:** A JSON response with the model's reply.

**Persistent gateway sessions:** The gateway accepts an optional `session_id` in the request body. Reuse the same ID and send only the new user message to continue a saved conversation. The CLI gateway stores turns in the configured data directory under `sessions/`; generated IDs are returned as `session_id` in JSON and in the `x-mindcore-session-id` response header. The `GET /v1/models` endpoint lists the configured model. Authenticated session management is available at `GET /v1/sessions` (list), `GET /v1/sessions/{session_id}` (read), and `DELETE /v1/sessions/{session_id}` (delete). Session IDs are restricted to safe filename characters. See [Gateway and Web Control UI](docs/GATEWAY_CONTROL_UI.md) for endpoint, authentication, and session details.

### ⚙️ Configuration

| Variable | Purpose | Default |
|----------|---------|:-------:|
| `MINDCORE_CONFIG` | Saved configuration file path | `./.mindcore/config.json` |
| `MINDCORE_BASE_URL` | Provider endpoint (overrides saved profile) | — |
| `MINDCORE_MODEL` | Model name | — |
| `MINDCORE_API_KEY_ENV` | Env var holding the API key | `OPENAI_API_KEY` |
| `MINDCORE_TOOL_TIMEOUT_MS` | Per-tool execution timeout | `30000` |
| `MINDCORE_WORKSPACE` | Workspace exposed to chat file tools | Current directory |
| `MINDCORE_EMBEDDING_MODEL` | Optional semantic memory model | — |
| `MINDCORE_BROWSER_CDP_URL` | Optional local Chromium CDP endpoint | — |
| `MINDCORE_MCP_COMMAND` | Trusted MCP stdio executable | — |
| `MINDCORE_MCP_ARGS` | MCP executable arguments as JSON array | `[]` |
| `MINDCORE_TELEGRAM_ALLOWED_USERS` | Comma-separated allowed Telegram user IDs | Deny all if unset |
| `MINDCORE_TELEGRAM_BOT_TOKEN` | Telegram bot token | Required for channel |
| `MINDCORE_WEBHOOK_SECRET` | HMAC secret (32+ characters) | Optional signed webhook channel |
| `MINDCORE_WEBHOOK_ALLOWED_USERS` | Comma-separated trusted webhook sender IDs | Deny all if unset |
| `MINDCORE_GATEWAY_HOST` / `PORT` | Gateway bind address and port | `127.0.0.1:3333` |
| `MINDCORE_GATEWAY_TOKEN` | Optional bearer token for gateway auth | — |
| `MINDCORE_ALLOW_REMOTE_GATEWAY` | Explicit remote bind opt-in | `false` |

> 💡 Local OpenAI-compatible endpoints may omit an API key. The gateway binds to **loopback only** by default — remote binding requires explicit opt-in and a bearer token.

### 🧭 Command reference

| I want to… | Command |
|------------|---------|
| Reinstall dependencies | `pnpm install` |
| Rebuild after code changes | `pnpm build` |
| Run tests | `pnpm test` |
| Configure MindCore interactively | `pnpm dev setup` |
| Check local configuration | `pnpm dev doctor` |
| Test provider connection | `pnpm dev doctor --provider` |
| Chat in the terminal | `pnpm dev chat` |
| Manage keyword memory | `pnpm dev memory <add|search|list|forget>` |
| Manage vector memory | `pnpm dev memory vector-<add|search|list|forget|purge-expired>` |
| Inspect MCP tools | `pnpm dev mcp` |
| Start the HTTP API | `pnpm dev gateway` |
| Start Telegram bot | `pnpm dev channels` |
| Manage scheduled jobs | `pnpm dev automation <add|cron-add|list|cancel|run>` |

For semantic memory, `pnpm dev memory vector-add --ttl-days 30 "remember this"` stores a chunk group with a 30-day TTL. `vector-forget <group-id>` removes all chunks in that group; `vector-purge-expired` physically removes expired records.

### 🛠 Troubleshooting

| Error | Cause | Fix |
|-------|-------|-----|
| `node: command not found` | Node.js not installed | Install Node.js 22+ from [nodejs.org](https://nodejs.org) |
| `pnpm: command not found` | pnpm not installed | `npm install -g pnpm` |
| `EACCES: permission denied` | Global pnpm folder needs permissions | Run `sudo pnpm install` (macOS/Linux) or use an admin shell (Windows) |
| `401 Unauthorized` | API key missing or wrong | Re-run Step 4 with the correct key, then Step 7 |
| `ECONNREFUSED` (local model) | Ollama/LM Studio isn't running | Start your local server first, then re-run Step 7 |
| `doctor` fails on config | Wrong env var name | Check `MINDCORE_BASE_URL` and `MINDCORE_MODEL` match your provider |
| Port `3333` in use | Another app owns the port | Stop the other app, or run `MINDCORE_GATEWAY_PORT=3334 pnpm dev gateway` |

### ✅ You are done when…

- `pnpm dev doctor` shows all ✓
- `pnpm dev chat` replies with streaming text
- (Optional) `curl` to the gateway returns JSON

That's it. MindCore AI is running on your machine. 🎉

---

### 🔟 (Optional) Start the Telegram channel

Create a Telegram bot with BotFather, find your numeric Telegram user ID (for example with a user-ID lookup bot), then set both values in your local environment. MindCore denies inbound users not listed in the allowlist:

```bash
export MINDCORE_TELEGRAM_BOT_TOKEN=your-telegram-bot-token
export MINDCORE_TELEGRAM_ALLOWED_USERS=123456789
pnpm dev channels
```

MindCore polls Telegram updates, routes incoming text messages into separate chat sessions, and sends the model response back to the same conversation. Keep the token private.

### 1️⃣1️⃣ (Optional) Enable local browser automation\n\nStart a separate Chromium profile with remote debugging enabled (see [Browser Automation](docs/BROWSER_AUTOMATION.md)), then configure:\n\n```bash\nexport MINDCORE_BROWSER_CDP_URL=http://127.0.0.1:9222\npnpm dev chat\n```\n\nMindCore exposes `browser.cdp` for listing tabs, navigating, reading visible page text, clicking CSS selectors, typing into the focused field, and pressing a small safe key set. **Every browser action requires explicit approval.** Only the local debugging endpoint is accepted; do not expose it to a network. Use a dedicated browser profile, not your everyday personal profile.\n\n### 1️⃣2️⃣ (Optional) Connect a trusted MCP tool server

Configure a local MCP server executable (example uses a trusted Node.js server):

```bash
export MINDCORE_MCP_COMMAND=node
export MINDCORE_MCP_ARGS='["./trusted-mcp-server.js"]'
pnpm dev mcp
pnpm dev chat
```

`pnpm dev mcp` lists the server tools. During chat, MindCore asks before executing tools when approval is enabled. MCP server processes run with your operating-system user permissions; only connect servers you trust.

### 1️⃣3️⃣ (Optional) Schedule an automation

Add a one-time Telegram message (timestamp is Unix milliseconds):

```bash
pnpm dev automation add welcome-reminder 1799000000000 '{"type":"telegram.send","chatId":"123456789","text":"Hello from MindCore"}'
```

Run the scheduler daemon in a separate terminal:

```bash
pnpm dev automation run
```

You can list or cancel jobs with `pnpm dev automation list` and `pnpm dev automation cancel <job-id>`. For an AI-generated scheduled task, use payload type `agent.prompt` with `chatId` and `prompt`. Recurring jobs accept an optional interval in milliseconds after the JSON payload.

---

## ✅ What Works Today

- Model-neutral agent loop with token streaming
- Bounded hierarchical agent delegation with approval-gated Researcher, Planner and Writer specialists (depth and handoff limits)
- Schema-validated tool registry with allowlist/denylist policies and approval-gated workspace file tools (list/read/write/delete)\n- Initial local Chromium CDP browser automation with explicit approval, HTTP(S)-only navigation and loopback-only debugging endpoint
- OpenAI-compatible provider adapter (SSE + streamed tool-call assembly)
- Provider retries transient network and HTTP failures up to two times with bounded backoff; permanent client errors are not retried
- OpenAI-compatible HTTP gateway with streaming `/v1/chat/completions`
- Local JSONL session persistence
- Persistent user-controlled keyword memory and optional embedding-backed vector retrieval
- Runtime configuration validation, interactive advanced setup wizard, and event bus
- Plugin lifecycle manager and Markdown skill discovery
- Checkpointed workflow engine with human-approval gates
- Interactive CLI: `chat`, `doctor`, `memory`, `gateway`, `channels`, `automation`, `mcp`
- Telegram Bot API polling adapter with normalized inbound messages and outbound text delivery
- Signed generic webhook channel with HMAC verification, sender allowlist, timestamp/replay protection, bounded payloads and persistent chat sessions
- Persistent one-shot, interval and timezone-aware cron scheduler with retries, Telegram delivery and agent-prompt jobs
- Initial MCP stdio client and tool bridge for `tools/list` and `tools/call`

---

## 🗺️ Roadmap

- [ ] Recursive / hierarchical multi-agent workflows
- [x] Initial approval-gated local Chromium browser automation (CDP)
- [x] Initial reciprocal-rank + similarity hybrid retrieval
- [x] Overlap-aware character chunking for long semantic memories
- [x] Per-record semantic memory TTL expiry and manual purge
- [ ] Reranking, background retention and index compaction
- [ ] Additional channels (WhatsApp, Discord, Slack, Signal, …)
- [x] Five-field cron schedules with IANA timezone support
- [ ] Scheduler web management, distributed locking and webhook triggers
- [ ] MCP configuration/management, remote transports, resources/prompts and full JSON Schema compatibility
- [ ] Voice and multimodal input
- [ ] Companion clients (Windows, Linux, macOS, Android, iOS)

---

## 🎯 Design Principles

- **Self-hostable** — no proprietary API, no mandatory account
- **Bring your own model** — hosted or local, your choice
- **Secure defaults** — least privilege, explicit approval, auditable execution
- **Modular** — swap providers, tools, storage, orchestration, and UI
- **Cross-platform** — Windows, Linux, macOS, Android, iOS where technically supported
- **Clean provenance** — no upstream code copied without compatibility, security, and license review

---

## 📚 Documentation

| Document | Description |
|----------|-------------|
| [Architecture & Roadmap](docs/ARCHITECTURE_RESEARCH_AND_ROADMAP.md) | Design decisions and delivery plan |
| [Security Model](docs/SECURITY_MODEL.md) | Threat model and current limitations |
| [Channels](docs/CHANNELS.md) | Messaging adapter design and Telegram setup |
| [Automation](docs/AUTOMATION.md) | Persistent scheduler API and delivery semantics |
| [MCP](docs/MCP.md) | MCP stdio client, tool bridge and security limits |
| [Semantic Memory](docs/SEMANTIC_MEMORY.md) | Embedding setup, vector commands and retrieval limits |
| [Filesystem Tools](docs/FILESYSTEM_TOOLS.md) | Workspace boundaries and file operation approvals |\n| [Browser Automation](docs/BROWSER_AUTOMATION.md) | Local Chromium CDP setup, supported actions and safety limits |

---

## 🤝 Contributing

Contributions are welcome! Please open an issue to discuss significant changes before submitting a PR.

---

## 📜 License

MIT License © 2026 [Live Media 48](https://github.com/LiveMedia48)
