# MindCore AI — Architecture Research & Build Roadmap

## Project objective

Build MindCore AI as an independent, production-oriented, self-hostable AI agent platform. The goal is feature depth and operational reliability comparable to, and eventually beyond, OpenClaw—not a cosmetic fork or a rebranded copy.

This repository is the product source of truth. External repositories are research references and optional sources of compatible components; they are not automatic dependencies.

## Non-negotiable project constraints

- Do not create a proprietary MindCore API, hosted API service, API gateway product, or mandatory MindCore API key.
- Support existing model providers and local model runtimes through provider adapters. Provider credentials belong to the user's own provider configuration.
- Keep the system modular, self-hostable, observable, testable, and secure by default.
- Do not copy an entire upstream repository blindly. Select code only when it is technically necessary, compatible, maintained, and its license/notice obligations are satisfied.
- Preserve upstream copyright and license notices for every reused component. Maintain a third-party notices register.
- No secrets, real credentials, personal data, generated build output, or local runtime state in Git.
- Do not claim a feature is implemented until code, tests, and documentation verify it.

## Primary reference: OpenClaw

Repository: https://github.com/openclaw/openclaw  
License: MIT — https://github.com/openclaw/openclaw/blob/main/LICENSE

OpenClaw is the primary functional reference. Its architecture and capabilities to inspect and selectively reproduce include:

1. Gateway/control plane: long-running process, WebSocket protocol, typed request/response/event frames, authentication, pairing, health and lifecycle.
2. Agent runtime: model streaming, context assembly, tool selection/execution, cancellation, retries, run ownership, event lifecycle and delivery.
3. Sessions and persistence: session identity, conversation history, routing, state recovery and durable storage.
4. Channels: messaging adapters and normalized inbound/outbound message handling.
5. Tools and skills: schemas, permission checks, tool registry, plugin/extension boundaries and skill discovery.
6. Nodes and companion clients: device pairing, capability declarations, permissions and remote actions.
7. Automation: scheduled jobs, cron, webhooks, background tasks and event triggers.
8. Browser and computer interaction: controlled browser sessions, page actions, screenshots and explicit safety boundaries.
9. Memory and knowledge: short/long-term memory, retrieval, workspace files and context management.
10. Multimodal: image, audio, voice, video and file workflows where supported by the selected model/provider.
11. User interfaces: web control surface, CLI/TUI and companion application integration.
12. Operations: configuration, logging, diagnostics, updates, packaging, deployment and security hardening.

OpenClaw's repository is very large and actively changing. We will map its subsystems and dependencies before deciding what to port, reimplement, or leave out. A wholesale copy would also import unrelated development tooling, tests, assets, platform-specific code and dependencies; it is not a sound integration strategy.

## Additional reference projects

These are research references, not blanket dependencies. Each component must be evaluated independently before adoption.

| Project | License reported by its repository | Areas to study | Repository |
|---|---|---|---|
| LangGraph | MIT | Stateful graph orchestration, checkpointing, durable execution, interrupt/resume and human approval | https://github.com/langchain-ai/langgraph |
| CrewAI | MIT | Role-based multi-agent teams, delegation, sequential/hierarchical processes and event-driven flows | https://github.com/crewAIInc/crewAI |
| Letta | Apache-2.0 | Persistent agent memory, memory blocks and stateful agents | https://github.com/letta-ai/letta |
| Agno | Apache-2.0 | Agent runtime, multimodal capabilities, tools, teams and operational platform patterns | https://github.com/agno-agi/agno |
| Microsoft Agent Framework | MIT | Workflow orchestration, multi-agent collaboration, checkpointing, MCP/A2A integration patterns | https://github.com/microsoft/agent-framework |

License notes:
- MIT-derived code requires retention of its copyright and permission notice.
- Apache-2.0-derived code requires the Apache license and applicable NOTICE/attribution obligations; do not remove patent, attribution or modification notices.
- A repository's top-level license does not automatically cover every bundled asset, model, dataset, extension or dependency. Check each relevant component.
- Keep MindCore-authored code clearly distinguishable from third-party-derived code.

## Proposed target architecture

The following is a design target, not a claim that these modules already exist.

- **Core runtime:** model-neutral agent loop, streaming, context assembly, cancellation and lifecycle events.
- **Model adapters:** provider-neutral interface for hosted and local model backends; no MindCore-owned model API.
- **Tool runtime:** typed tool registry, schema validation, permission scopes, approvals, isolation and audit trail.
- **Orchestration:** single-agent execution plus graph workflows, multi-agent delegation, handoffs and human-in-the-loop.
- **State and memory:** session store, durable checkpoints, searchable long-term memory and explicit retention controls.
- **Gateway:** local control plane and authenticated client protocol.
- **Connectors:** optional channel, browser, filesystem, device and external service adapters.
- **Automation:** schedules, triggers, queues and resumable background runs.
- **Multimodal:** provider-capability-aware image/audio/video/file handling.
- **Interfaces:** web UI, CLI and device clients.
- **Observability:** structured logs, traces, metrics, token/cost telemetry and reproducible run history.
- **Security:** least privilege, secret handling, sandboxing, prompt-injection defenses, policy checks and human approval for sensitive actions.

## Delivery sequence

### Phase 0 — Source and license audit
- Map OpenClaw's complete top-level layout and critical runtime paths.
- Trace gateway → session → agent loop → tool execution → channel delivery.
- Map providers, extensions, skills, nodes, UI and mobile clients.
- Inspect the additional reference projects for specific gaps.
- Record component-level license, dependencies, platform constraints and security risks.

### Phase 1 — Runnable foundation
- Define supported runtime, package/workspace structure and development commands.
- Add configuration validation, structured logging, typed errors and test infrastructure.
- Implement the smallest end-to-end local agent flow using a user-configured existing model provider.
- Add safe secret handling and an example environment file without real credentials.

### Phase 2 — Agent and tool runtime
- Streaming agent loop, tool schemas, tool registry, permission policies and cancellation.
- Session persistence, checkpoints, retries and recoverable runs.
- Human approval gates and audit records.

### Phase 3 — Gateway and interfaces
- Authenticated local gateway protocol.
- CLI and web control interface.
- Session management, event streaming and diagnostics.

### Phase 4 — Advanced orchestration and memory
- Stateful graph workflows, multi-agent teams, delegation and handoffs.
- Persistent memory, retrieval and user-controlled memory management.
- Background jobs and scheduled automation.

### Phase 5 — Ecosystem and multimodal capabilities
- Channel adapters, skills/extensions, MCP/A2A-compatible integrations where appropriate.
- Browser automation and companion/device nodes with explicit permission controls.
- Image, audio, voice, video and document capabilities according to provider support.

### Phase 6 — Production hardening
- Cross-platform packaging and deployment.
- Security review, threat modeling, integration/e2e tests, performance tests and recovery tests.
- Documentation, migration guidance and reproducible releases.

## Acceptance criteria

A feature is complete only when:
1. Its implementation is present in this repository.
2. Automated tests cover success, failure and security-sensitive paths.
3. Configuration and setup instructions are documented.
4. Provider/API credentials are never hard-coded.
5. License obligations and upstream attribution are recorded where applicable.
6. It works on the declared supported platforms, or limitations are explicit.

## Current repository status (2026-12-01)

The early-alpha implementation now includes a model-neutral agent loop with token streaming, bounded parallel delegation and depth-limited approval-gated Researcher/Planner/Writer specialist handoffs in interactive chat, a schema-validated tool registry with allowlist/denylist policy and execution timeouts, an OpenAI-compatible adapter with SSE streaming, streamed function-call assembly, and bounded retries for transient provider failures, validated configuration, local JSONL session persistence, user-controlled keyword memory plus an optional embedding-backed vector store with overlap-aware character chunking, cosine-similarity retrieval, initial reciprocal-rank hybrid context fusion, and per-record TTL with manual purge, an asynchronous event bus, plugin lifecycle management, Markdown skill discovery, checkpointed workflows with approval gates and disk-backed resume state, and CLI commands for chat, diagnostics, keyword/vector memory, the HTTP gateway, Telegram and signed webhook channel operation, scheduled automation, and MCP tool discovery. Interactive chat also registers workspace-scoped filesystem tools; writes and deletes require approval. The optional HTTP gateway is loopback-first, supports bearer-token authentication for remote binding, request limits and SSE chat streaming, OpenAI-compatible model listing, reusable persistent session IDs, bounded recent-history context, and authenticated session list/read/delete endpoints. A self-hosted browser control UI supports token entry, model discovery, chat, session loading/deletion, a pending tool-approval queue that displays validated arguments, and a recent approval-decision history backed by a bounded JSONL audit file with restrictive permissions, symlink protection, serialized durable writes, and authenticated history access; it keeps the bearer token in page memory only and applies a restrictive content security policy. Gateway turns are stored in the configured session store; session file reads and writes reject final-component symlinks; same-session gateway turns are serialized. The Telegram adapter uses long polling, normalizes inbound text, routes each conversation to a persistent session, and sends model replies to the originating chat. A generic signed webhook channel verifies HMAC-SHA256, sender allowlists, timestamps and replay IDs, then returns agent replies to the request. A file-backed automation scheduler supports one-shot, interval, and five-field cron jobs with IANA timezone evaluation and retry handling. GitHub Actions runs typecheck, tests, and build; automated tests cover the main runtime, provider, gateway, channel, scheduler, storage, policy, plugin, skill, and workflow paths.

This remains an early-alpha foundation, not feature parity with OpenClaw and not production-ready. The scheduler has CLI commands for adding, cron-adding, listing, cancelling, and running Telegram message or agent-prompt jobs; it still lacks web management, distributed locking, holiday/calendar rules, and event-triggered workflows. The Telegram adapter is text-only; additional native channels, Telegram-native webhook mode, rich media, and group policies are not yet implemented. An initial MCP stdio client and tool bridge now support tool discovery and calls with a limited fail-closed JSON Schema validator; MCP server management, remote transports, resources/prompts, and A2A remain future work. Browser automation, learned/advanced reranking, token-aware chunking, voice and multimodal pipelines, companion clients, full tool sandboxing, tamper-evident or centralized compliance audit integration and advanced graphical workflow controls, remote-node pairing, and production hardening also remain future delivery work. Do not advertise these as implemented until code and tests exist.
