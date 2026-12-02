---
summary: "Run the ACP bridge for IDE integrations"
read_when:
  - Setting up ACP-based IDE integrations
  - Checking T3 Code ACP compatibility
  - Debugging ACP session routing to the Gateway
title: "ACP"
---

Run the [Agent Client Protocol (ACP)](https://agentclientprotocol.com/) bridge that talks to an MindCore Gateway.

`mindcore acp` speaks ACP over stdio for IDEs and forwards prompts to the Gateway over WebSocket, keeping ACP sessions mapped to Gateway session keys. It is a Gateway-backed ACP bridge, not a full ACP-native editor runtime: it focuses on session routing, prompt delivery, and streaming updates.

If you want an external MCP client to talk directly to MindCore channel conversations instead of hosting an ACP harness session, use [`mindcore mcp serve`](/cli/mcp) instead.

## What this is not

`mindcore acp` means MindCore acts as an ACP server: an IDE or ACP client connects to MindCore, and MindCore forwards that work into a Gateway session.

This is different from [ACP Agents](/tools/acp-agents), where MindCore runs an external harness such as Codex or Claude Code through `acpx`.

Quick rule:

- editor/client wants to talk ACP to MindCore: use `mindcore acp`
- MindCore should launch Codex/Claude/Gemini as an ACP harness: use `/acp spawn` and [ACP Agents](/tools/acp-agents)

## Compatibility matrix

| ACP area                                                              | Status      | Notes                                                                                                                                                                                                                                 |
| --------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `initialize`, `newSession`, `prompt`, `cancel`                        | Implemented | Core bridge flow over stdio to Gateway chat/send + abort.                                                                                                                                                                             |
| `listSessions`, slash commands                                        | Implemented | Session list works against Gateway session state with bounded cursor pagination and `cwd` filtering where Gateway session rows carry workspace metadata; commands are advertised via `available_commands_update`.                     |
| Session lineage metadata                                              | Implemented | Session listings and session info snapshots include MindCore parent and child lineage in `_meta` so ACP clients can render subagent graphs without private Gateway side channels.                                                     |
| `resumeSession`, `closeSession`                                       | Implemented | Resume rebinds an ACP session to an existing Gateway session without replaying history. Close cancels active bridge work, resolves pending prompts as cancelled, and releases bridge session state.                                   |
| `loadSession`                                                         | Partial     | Rebinds the ACP session to a Gateway session key and replays ACP event-ledger history for bridge-created sessions. Older/no-ledger sessions fall back to stored user/assistant text.                                                  |
| Prompt content (`text`, embedded `resource`, images)                  | Partial     | Text/resources flatten into chat input; images become Gateway attachments.                                                                                                                                                            |
| Session modes                                                         | Partial     | `session/set_mode` is supported; the bridge exposes Gateway-backed session controls for thought level, tool verbosity, reasoning, usage detail, and elevated actions. Broader ACP-native mode/config surfaces are still out of scope. |
| Thought streaming                                                     | Implemented | Model thinking content streams as `agent_thought_chunk` session updates. ACP-native session plans are not emitted.                                                                                                                    |
| Session info and usage updates                                        | Partial     | The bridge emits `session_info_update` and best-effort `usage_update` notifications from cached Gateway session snapshots. Usage is approximate and only sent when Gateway token totals are marked fresh.                             |
| Tool streaming                                                        | Partial     | `tool_call`/`tool_call_update` events include raw I/O, text content, and best-effort file locations when Gateway tool args/results expose them. Embedded terminals and richer diff-native output are not exposed.                     |
| Exec approvals                                                        | Partial     | Gateway exec approval prompts during active ACP prompt turns relay to the ACP client with `session/request_permission`.                                                                                                               |
| Per-session MCP servers (`mcpServers`)                                | Unsupported | Bridge mode rejects per-session MCP server requests. Configure MCP on the MindCore Gateway or agent instead.                                                                                                                          |
| Client filesystem methods (`fs/read_text_file`, `fs/write_text_file`) | Unsupported | The bridge does not call ACP client filesystem methods.                                                                                                                                                                               |
| Client terminal methods (`terminal/*`)                                | Unsupported | The bridge does not create ACP client terminals or stream terminal ids through tool calls.                                                                                                                                            |

Visible assistant text appears as append-only `agent_message_chunk` updates, including narration before tool calls and the answer afterward. Providers without explicit text phases do not retroactively reclassify earlier text when tools or reasoning arrive. Explicit OpenAI Responses and Harmony commentary/final phases remain distinct, so narration is preserved once and the final answer streams completely. Reasoning visibility and private-tag filtering still apply.

The bridge does not relay structured user questions. Its turns omit `ask_user`,
so the assistant asks in ordinary text. A later turn from a supported client,
such as the Control UI, restores structured questions in the same Gateway session.

Gateway failure explanations appear as `[MindCore interruption]` message updates before the prompt settles and are included in session replay. A partial answer that reaches the model output token limit returns the ACP stop reason `max_tokens`; user cancellation returns `cancelled`. If you press Stop during a bridge disconnect, keep the bridge open: it sends the Stop for that specific run when it reconnects.

If a prompt also delivers its reply to a channel (`_meta.deliver: true`), a brief bridge reconnect resumes the pending editor prompt without resending the message to the channel. If the Gateway confirms a timed-out run had no reply, the editor shows the timeout. If its reply is still being published, the bridge rechecks the run and recovers the saved text. If live delivery resumes and the Gateway has not reported a final result yet, the prompt keeps waiting for its reply.

## Known limitations

- ACP v1 cannot retract or replace text already displayed. Repeated snapshots of the same item append only a suffix that extends the displayed text; incompatible rewrites are ignored rather than replayed as duplicated narration.
- `loadSession` replays complete ACP event-ledger history only for bridge-created sessions. Older/no-ledger sessions use transcript fallback and do not reconstruct historic tool calls or system notices. Replay history is bounded by session, event, and retained-content limits; the default byte budget is 16 MiB of UTF-8 text plus row overhead. Truncated history also uses transcript fallback. See [ACP replay accounting](/reference/database-schemas#acp-replay-accounting).
- When replay events are truncated but the ledger session metadata survives, loading the session preserves its stored Gateway key and uses that session's transcript fallback.
- If multiple ACP clients share the same Gateway session key, event and cancel routing are best-effort rather than strictly isolated per client. Prefer the default isolated `acp-bridge:<uuid>` sessions when you need clean editor-local turns.
- Gateway stop states translate into ACP stop reasons, but that mapping is less expressive than a fully ACP-native runtime.
- Session controls surface a focused subset of Gateway knobs: thought level, tool verbosity, reasoning, usage detail, and elevated actions. Model selection and exec-host controls are not exposed as ACP config options.
- `session_info_update` and `usage_update` derive from Gateway session snapshots, not live ACP-native runtime accounting. Usage is approximate, carries no cost data, and is only emitted when the Gateway marks total token data as fresh.
- Tool follow-along data is best-effort: the bridge surfaces file paths that appear in known tool args/results, but does not emit ACP terminals or structured file diffs.
- Exec approval relay is scoped to the active ACP prompt turn; approvals from other Gateway sessions are ignored.

## Usage

```bash
mindcore acp

# Remote Gateway
mindcore acp --url wss://gateway-host:18789 --token <token>

# Remote Gateway (token from file)
mindcore acp --url wss://gateway-host:18789 --token-file ~/.mindcore/gateway.token

# Attach to an existing session key
mindcore acp --session agent:main:main

# Attach by label (must already exist)
mindcore acp --session-label "support inbox"

# Reset the session key before the first prompt
mindcore acp --session agent:main:main --reset-session
```

For a new bridge-owned session, ACP `session/new` persists its absolute `cwd`
through Gateway session creation, so later prompts execute in that directory.
The directory is on the Gateway host and follows its existing workspace and
`operator.admin` policy. Sessions selected by key or label retain their existing
Gateway-owned directory. `--no-prefix-cwd` only controls the prompt's directory
hint. Text-only commands registered on the Gateway, such as `/compact` or an
active plugin’s `/pair qr`, go through without the hint. The Gateway also
recognizes `/ pair qr` and `/pair: status`. With an explicit `--session` key,
the first prompt can be a command; `--require-existing` still requires the
session to exist. Ordinary text such as `/etc contains the defaults` keeps the hint.

## ACP client (debug)

Use the built-in ACP client to sanity-check the bridge without an IDE. It spawns the ACP bridge and lets you type prompts interactively.

After a session is established, an unexpected server signal exit makes the client exit with status `1`. An explicit `exit` or `quit` remains successful when it stops the server by signal. Numeric server exit codes are propagated, including a nonzero code returned during an explicit quit. Closing interactive input, including Ctrl-D at an empty prompt, uses the same client-owned shutdown path; it does not wait for an in-flight response to finish.

During startup, SIGINT or SIGTERM stops and joins the spawned server before the
client exits with status `130` or `143`, respectively, without opening a prompt.

```bash
mindcore acp client

# Point the spawned bridge at a remote Gateway
mindcore acp client --server-args --url wss://gateway-host:18789 --token-file ~/.mindcore/gateway.token

# Override the server command (default: mindcore)
mindcore acp client --server "node" --server-args mindcore.mjs acp --url ws://127.0.0.1:19001
```

Permission model (client debug mode):

- Auto-approval is allowlist-based and applies only to trusted core tool IDs.
- `read` auto-approval is scoped to the current working directory (`--cwd` when set).
- ACP only auto-approves narrow readonly classes: scoped `read` calls under the active cwd, plus readonly search tools (`search`, `web_search`, `memory_search`). Unknown/non-core tools, out-of-scope reads, exec-capable tools, control-plane tools, mutating tools, and interactive flows always require explicit prompt approval.
- Server-provided `toolCall.kind` is treated as untrusted metadata, not an authorization source.
- This ACP bridge policy is separate from ACPX harness permissions. If you run MindCore through the `acpx` backend, `plugins.entries.acpx.config.permissionMode=approve-all` is the break-glass "yolo" switch for that harness session.

## Protocol smoke testing

For protocol-level debugging, start a Gateway with isolated state and drive `mindcore acp` over stdio with an ACP JSON-RPC client. Cover `initialize`, `session/new`, `session/list` with an absolute `cwd`, `session/resume`, `session/close`, duplicate close, and missing resume.

The proof should include the advertised lifecycle capabilities, a Gateway-backed session row, update notifications, and the Gateway `sessions.list` log:

```json
{
  "initialize": {
    "protocolVersion": 1,
    "agentCapabilities": {
      "sessionCapabilities": {
        "list": {},
        "resume": {},
        "close": {}
      }
    }
  },
  "listSessions": {
    "sessions": [
      {
        "sessionId": "agent:main:acp-smoke",
        "cwd": "/path/to/workspace",
        "_meta": {
          "sessionKey": "agent:main:acp-smoke",
          "kind": "direct"
        }
      }
    ],
    "nextCursor": null
  },
  "notifications": ["session_info_update", "available_commands_update", "usage_update"],
  "gatewayLogTail": ["[gateway] ready", "[ws] ⇄ res ✓ sessions.list 305ms"]
}
```

Avoid using `mindcore gateway call sessions.list` as the only ACP proof. That CLI path may request a fresh-token operator scope upgrade; ACP bridge correctness is proven by ACP stdio frames plus the Gateway `sessions.list` log.

## How to use this

Use ACP when an IDE (or other client) speaks Agent Client Protocol and you want it to drive an MindCore Gateway session.

1. Check that the Gateway is running (local or remote).
2. Configure the Gateway target (config or flags).
3. Point your IDE to run `mindcore acp` over stdio.

Example config (persisted):

```bash
mindcore config set gateway.remote.url wss://gateway-host:18789
mindcore config set gateway.remote.token <token>
```

Example direct run (no config write):

```bash
mindcore acp --url wss://gateway-host:18789 --token <token>
# preferred for local process safety
mindcore acp --url wss://gateway-host:18789 --token-file ~/.mindcore/gateway.token
```

## Selecting agents

ACP does not pick agents directly. It routes by the Gateway session key. Use agent-scoped session keys to target a specific agent:

```bash
mindcore acp --session agent:main:main
mindcore acp --session agent:design:main
mindcore acp --session agent:qa:bug-123
```

Each ACP session maps to a single Gateway session key. One agent can have many sessions; ACP defaults to an isolated `acp-bridge:<uuid>` session unless you override the key or label.

Per-session `mcpServers` are not supported in bridge mode. If an ACP client sends them during `newSession` or `loadSession`, the bridge returns a clear error instead of silently ignoring them.

If you want ACPX-backed sessions to see MindCore plugin tools or selected built-in tools such as `cron`, enable the gateway-side ACPX MCP bridges instead of trying to pass per-session `mcpServers`. See [ACP Agents](/tools/acp-agents-setup#plugin-tools-mcp-bridge) and [MindCore tools MCP bridge](/tools/acp-agents-setup#mindcore-tools-mcp-bridge).

## Use from `acpx` (Codex, Claude, other ACP clients)

If you want a coding agent such as Codex or Claude Code to talk to your MindCore bot over ACP, use `acpx` with its built-in `mindcore` target.

`acpx` here is the separate `acpx` CLI from npm, installed on the machine that
runs the coding agent. It is not the same thing as the `@openclaw/acpx` MindCore
plugin described in [ACP Agents](/tools/acp-agents-setup#plugin-setup-for-acpx-backend),
which embeds the ACP runtime in the Gateway and installs no `acpx` binary.

Typical flow:

1. Install the `acpx` CLI on the coding agent's machine and run the Gateway,
   making sure the ACP bridge can reach it.
2. Point `acpx mindcore` at `mindcore acp`.
3. Target the MindCore session key you want the coding agent to use.

Examples:

```bash
# One-shot request into your default MindCore ACP session
acpx mindcore exec "Summarize the active MindCore session state."

# Persistent named session for follow-up turns
acpx mindcore sessions ensure --name codex-bridge
acpx mindcore -s codex-bridge --cwd /path/to/repo \
  "Ask my MindCore work agent for recent context relevant to this repo."
```

If you want `acpx mindcore` to target a specific Gateway and session key every time, override the `mindcore` agent command in `~/.acpx/config.json`:

```json validate=false
{
  "agents": {
    "mindcore": {
      "command": "env MINDCORE_HIDE_BANNER=1 MINDCORE_SUPPRESS_NOTES=1 mindcore acp --url ws://127.0.0.1:18789 --token-file ~/.mindcore/gateway.token --session agent:main:main"
    }
  }
}
```

For a repo-local MindCore checkout, use the direct CLI entrypoint instead of the dev runner so the ACP stream stays clean:

```bash
env MINDCORE_HIDE_BANNER=1 MINDCORE_SUPPRESS_NOTES=1 node mindcore.mjs acp ...
```

This is the easiest way to let Codex, Claude Code, or another ACP-aware client pull contextual information from an MindCore agent without scraping a terminal.

## T3 Code compatibility

[T3 Code](https://github.com/pingdotgg/t3code) is an ACP client, but ordinary T3
threads cannot currently use the MindCore bridge. T3
[injects a `t3-code` MCP server](https://github.com/pingdotgg/t3code/blob/6d46336476941257d774be7c7733e9caf201fec2/packages/provider-acp/src/server/adapter.ts#L649-L684)
into session setup; MindCore
[rejects nonempty per-session MCP lists](https://github.com/mindcore/mindcore/blob/96e05f7ca44513a65c7ae5f5a9e49c187cd77b75/src/acp/translator.ts#L572-L580)
with this diagnostic:

```text
ACP bridge mode does not support per-session MCP servers. Configure MCP on the MindCore gateway or agent instead.
```

A successful provider probe does not establish that an ordinary thread can
start. Configuring MCP on the Gateway does not remove the server T3 injects.
**Upstream unblock:** T3 must provide a supported way to omit its per-session
MCP injection and send `mcpServers: []` during session creation, loading, and
resuming. Then verify a real thread, follow-up, and reopen before claiming
compatibility.

Once that prerequisite is met, the [T3 local-command provider](https://github.com/pingdotgg/t3code/blob/6d46336476941257d774be7c7733e9caf201fec2/docs/user/providers-acp.md#add-a-local-command)
uses executable `mindcore` with one literal argument, `acp`, on the T3 server
environment. No MindCore `acpx` plugin or acpx `t3` built-in is needed; this is
T3 driving MindCore, rather than MindCore launching T3.

## Zed editor setup

Add a custom ACP agent in `~/.config/zed/settings.json` (or use Zed's Settings UI):

```json
{
  "agent_servers": {
    "MindCore ACP": {
      "type": "custom",
      "command": "mindcore",
      "args": ["acp"],
      "env": {}
    }
  }
}
```

To target a specific Gateway or agent:

```json
{
  "agent_servers": {
    "MindCore ACP": {
      "type": "custom",
      "command": "mindcore",
      "args": [
        "acp",
        "--url",
        "wss://gateway-host:18789",
        "--token",
        "<token>",
        "--session",
        "agent:design:main"
      ],
      "env": {}
    }
  }
}
```

In Zed, open the Agent panel and select "MindCore ACP" to start a thread.

## Session mapping

By default, ACP bridge sessions get an isolated Gateway session key with an `acp-bridge:` prefix. These normal-model bridge sessions are synthetic and disposable: they are subject to stale-entry pruning and are not treated as protected human conversation surfaces. To reuse a known session, pass a session key or label:

- `--session <key>`: use a specific Gateway session key.
- `--session-label <label>`: resolve an existing session by label.
- `--reset-session`: mint a fresh session id for that key (same key, new transcript).

If your ACP client supports metadata, you can override per session:

```json
{
  "_meta": {
    "sessionKey": "agent:main:main",
    "sessionLabel": "support inbox",
    "resetSession": true
  }
}
```

Learn more about session keys at [/concepts/session](/concepts/session).

## Options

- `--url <url>`: Gateway WebSocket URL (defaults to `gateway.remote.url` when configured).
- `--token <token>`: Gateway auth token.
- `--token-file <path>`: read Gateway auth token from file.
- `--password <password>`: Gateway auth password.
- `--password-file <path>`: read Gateway auth password from file.
- `--session <key>`: default session key.
- `--session-label <label>`: default session label to resolve.
- `--require-existing`: fail if the session key/label does not exist.
- `--reset-session`: reset the session key before first use.
- `--no-prefix-cwd`: do not prefix prompts with the working directory.
- `--provenance <off|meta|meta+receipt>`: include ACP provenance metadata or receipts.
- `--verbose, -v`: verbose logging to stderr.

Security note:

- `--token` and `--password` can be visible in local process listings on some systems. Prefer `--token-file`/`--password-file` or environment variables (`MINDCORE_GATEWAY_TOKEN`, `MINDCORE_GATEWAY_PASSWORD`).
- Gateway auth resolution follows the shared contract used by other Gateway clients:
  - local mode: `gateway.auth.*` then env (`MINDCORE_GATEWAY_*`), falling back to `gateway.remote.*` only when `gateway.auth.*` is unset (a configured-but-unresolved local SecretRef stops authentication instead of silently falling back)
  - remote mode: `gateway.remote.*` with env/config fallback per remote precedence rules
  - `--url` is override-safe and does not reuse implicit config/env credentials; pass explicit `--token`/`--password` (or file variants)

### `acp client` options

- `--cwd <dir>`: working directory for the ACP session.
- `--server <command>`: ACP server command (default: `mindcore`).
- `--server-args <args...>`: extra arguments passed to the ACP server.
- `--server-verbose`: enable verbose logging on the ACP server.
- `--verbose, -v`: verbose client logging.
- `mindcore acp client` sets `MINDCORE_SHELL=acp-client` on the spawned bridge process, which can be used for context-specific shell/profile rules.

## Related

- [CLI reference](/cli)
- [ACP agents](/tools/acp-agents)
