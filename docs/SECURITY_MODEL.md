# MindCore AI Security Model

## Implemented foundation controls
- Model endpoint URLs are validated; HTTPS is required except for loopback development endpoints.
- Provider credentials are designed to be supplied through the operator environment, never committed in source.
- Tool arguments are validated against their declared Zod schemas before execution.
- Session identifiers are restricted to a safe character set to prevent path traversal.
- Session history injected into model context is bounded to recent messages and a character budget; oversized latest messages are truncated.
- Session data is stored locally with owner-only file creation modes where supported.
- Session file access uses no-follow flags for the final path component where supported; the gateway serializes turns and management reads/deletes per session to avoid interleaving.
- The gateway's per-client rate-limit map is bounded; when capacity is reached, new client buckets are rejected rather than growing memory without limit.
- The self-hosted control UI uses a restrictive Content Security Policy, no third-party assets, and keeps entered bearer tokens in page memory only.
- Sensitive gateway tools can request approval through an authenticated pending-approval API; the control UI displays the tool and validated arguments. Decisions are explicit, pending requests time out, the queue is capped at 256 requests, and aborted or closed runs fail closed.
- The HTTP gateway binds to loopback by default. Remote binding requires explicit `allowRemote=true` and a bearer token; configured tokens are compared in constant time.
- The gateway enforces request-body limits, per-client rate limits, request/header timeouts, and aborts streamed runs when the client disconnects.
- Telegram credentials are supplied through an environment variable and are not written to configuration files or logs. Telegram polling uses HTTPS, only forwards text message content, and requires an explicit numeric sender-ID allowlist; messages from other users are ignored.
- Telegram shutdown propagates an abort signal into the active agent run so a graceful channel stop can cancel in-flight model requests.
- MCP stdio servers are started with `shell: false`; tool schemas are checked against the supported subset before registration and arguments are validated again at execution. Configured MCP executables still run with the host user's permissions and are not sandboxed.
- Interactive chat filesystem tools are scoped to a configured workspace root, reject traversal and external symlink resolution, limit file sizes, and require approval for writes and deletes. This is not an OS-level sandbox.
- Tool execution supports a bounded timeout and propagates an abort signal to cooperative tools.
- Local memory and session files are excluded from Git by default; they are plaintext local data, so operators must protect the host filesystem and avoid storing credentials or secrets in memory.

## Trust boundaries
Model output and loaded skill instructions are untrusted input. Plugin packages execute code in the host process and must be installed only from sources the operator trusts. A tool call is not authorization. Every production tool host must independently enforce allowlists, least privilege, approval gates for sensitive actions, timeouts, and isolation.

## Not yet implemented
This foundation does not provide a complete execution sandbox, advanced approval history/workflow UI, remote-node pairing/security, or prompt-injection-proof operation. Plugin code still runs in-process. Tool timeouts can stop the runtime from waiting indefinitely and signal cooperative tools, but cannot forcibly terminate arbitrary JavaScript code that ignores its abort signal.

## Secrets
Use environment variables or an external secret manager. Never commit real credentials or include them in logs, session exports, or issue reports. Rotate any credential that is exposed.
