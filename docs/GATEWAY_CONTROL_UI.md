# Gateway and Web Control UI

MindCore's HTTP gateway is intended for local, self-hosted control. By default it listens on `127.0.0.1:3333`.

## Start

```bash
pnpm dev gateway
```

Open the printed **Control UI** address (normally `http://localhost:3333`). The page can discover the configured model, start chats, load stored sessions, and delete a session.

## Authentication and network exposure

- The health check is public and returns only a minimal status.
- If `MINDCORE_GATEWAY_TOKEN` is configured, the API requires `Authorization: Bearer <token>`.
- Remote binding requires both `MINDCORE_ALLOW_REMOTE_GATEWAY=true` and a non-empty bearer token.
- Enter the token in the UI's token field and press **Connect**. The UI keeps it in page memory only; it does not write it to local storage.
- The UI is served with a restrictive Content Security Policy and no third-party scripts, fonts, or network dependencies.
- Do not expose the gateway directly to the public internet. Use a trusted private network or authenticated reverse proxy with TLS if remote access is required.

## HTTP endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Minimal health check |
| GET | `/v1/models` | List the configured model |
| POST | `/v1/chat/completions` | OpenAI-compatible chat and SSE streaming |
| GET | `/v1/sessions` | List up to 100 session IDs and message counts |
| GET | `/v1/sessions/{session_id}` | Read a saved session |
| DELETE | `/v1/sessions/{session_id}` | Delete a saved session |
| GET | `/v1/approvals` | List pending sensitive-tool approvals |
| GET | `/v1/approvals/history?limit=30` | Read the latest completed approval decisions (1–100) |

| POST | `/v1/approvals/{approval_id}` | Approve or deny a pending tool call |

All API routes except `/health` require the configured bearer token when one is set. The browser UI itself is served without API credentials so the user can enter the token; the UI's API requests remain authenticated. Authenticated control and chat endpoints share the per-client rate limit.

## Session continuity

A request may include a `session_id`. The gateway returns the selected ID in the JSON response and the `x-mindcore-session-id` header. If the request contains only one new user message, MindCore appends it to the saved session history before running the agent. Clients that send a complete conversation history may continue to send that history normally.

Session IDs are restricted to safe filename characters. The CLI injects a `FileSessionStore` under the configured data directory, normally `.mindcore/sessions/`. Model context and session detail reads are bounded to the latest 200 messages and 100,000 characters by default. Concurrent requests for the same session are serialized; session reads and deletion coordinate with active turns. Session file operations reject final-component symbolic links.

## Streaming

Set `stream: true` on `POST /v1/chat/completions` to receive OpenAI-style Server-Sent Events. Closing the stream aborts the agent run through its `AbortSignal`.

## Current UI limits

The control UI is an initial lightweight text interface that streams assistant output, supports stopping an in-flight request, and provides a pending tool-approval queue displaying the tool and validated arguments. It also displays a bounded recent approval history with the tool, session, decision outcome, and decision time. The authenticated history endpoint retains at most 100 decisions in memory; records are lost when the gateway process restarts and are not a durable compliance audit log. Pending approvals expire after two minutes by default and the broker caps the queue at 256 requests; overflow is denied. It does not yet provide run tracing, workflow editing, or browser automation controls. Tool and gateway security policies still apply independently of the UI.
