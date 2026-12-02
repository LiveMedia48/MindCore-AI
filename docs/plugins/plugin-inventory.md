---
summary: "Generated inventory of MindCore plugins shipped in core, published externally, or kept source-only"
read_when:
  - You are deciding whether a plugin ships in the core npm package or installs separately
  - You are updating bundled plugin package metadata or release automation
  - You need the current internal vs external plugin list
title: "Plugin inventory"
---

<!-- Generated file. Do not edit by hand.
Run `pnpm plugins:inventory:gen` to rebuild it. -->

This page lists every MindCore plugin with its package, install route, and
description. Operators use it to find a plugin and to see whether that plugin
needs a separate install. Maintainers use it to check bundled plugin metadata
and release automation.

## Definitions

- **Core npm package:** built into the `mindcore` npm package and available without a separate plugin install.
- **Official external package:** MindCore-maintained plugin omitted from the core npm package, kept in this official inventory, and installed on demand through ClawHub and/or npm.
- **Source checkout only:** repo-local plugin omitted from published npm artifacts and not advertised as an installable package.

Source checkouts are different from npm installs: after `pnpm install`, bundled
plugins load from `extensions/<id>` so local edits and package-local workspace
dependencies are available.

## Install a plugin

Use the install route in each entry to decide whether install is needed. Plugins
that say `included in MindCore` are already present in the core package.
Official external packages need one install. Installation applies to the running
local Gateway without restarting it; start the Gateway if it was stopped.

For example, Discord is an official external package:

```bash
mindcore plugins install @openclaw/discord
mindcore plugins inspect discord --runtime --json
```

Package specs, including `@openclaw/*`, install from ClawHub by default. Only
bare plugin ids without a version or tag retain bundled and official catalog
shortcuts. Use `clawhub:@openclaw/discord`
or `npm:@openclaw/discord` when you need an explicit source. After install,
follow the plugin's setup doc, such as [Discord](/channels/discord), to add
credentials and channel config. See
[Manage plugins](/plugins/manage-plugins) for update, uninstall, and publishing
commands.

Each entry lists the package, distribution route, and description.

## Core npm package

80 plugins

- **[a2a](/plugins/reference/a2a)** (`@openclaw/a2a`) - included in MindCore. A2A v1.0 Agent-to-Agent protocol channel plugin.

- **[active-memory](/plugins/reference/active-memory)** (`mindcore`) - included in MindCore. Runs bounded pre-reply memory retrieval and implements per-agent Remember across conversations for eligible private conversations.

- **[admin-http-rpc](/plugins/reference/admin-http-rpc)** (`@openclaw/admin-http-rpc`) - included in MindCore. MindCore admin HTTP RPC endpoint.

- **[advisor](/plugins/reference/advisor)** (`@openclaw/advisor`) - included in MindCore. Reviews ongoing agent work on the session's own model and offers one short correction.

- **[agent-guidance](/plugins/reference/agent-guidance)** (`@openclaw/agent-guidance`) - included in MindCore. Shares instruction files across selected agents without editing their workspace files.

- **[agentsapi](/plugins/reference/agentsapi)** (`@openclaw/agentsapi`) - included in MindCore. OpenAI Agents API harness with hosted or self-hosted sessions.

- **[alibaba](/plugins/reference/alibaba)** (`@openclaw/alibaba-provider`) - included in MindCore. Adds video generation provider support.

- **[anthropic](/plugins/reference/anthropic)** (`@openclaw/anthropic-provider`) - included in MindCore. Anthropic models, Claude CLI, and native Claude session catalog.

- **[apple-fm](/plugins/reference/apple-fm)** (`@openclaw/apple-fm-provider`) - included in MindCore. On-device Apple Intelligence inference for lightweight setup and short tasks.

- **[autoreview](/plugins/reference/autoreview)** (`@openclaw/autoreview`) - included in MindCore. Review changes in the current sandbox with the installed Auto Review helper.

- **[azure-speech](/plugins/reference/azure-speech)** (`@openclaw/azure-speech`) - included in MindCore. Azure AI Speech text-to-speech (MP3, native Ogg/Opus voice notes, PCM telephony).

- **[beam](/plugins/reference/beam)** (`@openclaw/beam`) - included in MindCore. Receive coding-session snapshots for viewing and Team handoff.

- **[bifrost](/plugins/reference/bifrost)** (`@openclaw/bifrost-provider`) - included in MindCore. Adds Bifrost model provider support to MindCore.

- **[bonjour](/plugins/reference/bonjour)** (`@openclaw/bonjour`) - included in MindCore. Advertise the local MindCore gateway over Bonjour/mDNS.

- **[browser](/plugins/reference/browser)** (`@openclaw/browser-plugin`) - included in MindCore. Adds agent-callable tools.

- **[canvas](/plugins/reference/canvas)** (`@openclaw/canvas-plugin`) - included in MindCore. Presents hosted widget documents on paired macOS panels.

- **[clawrouter](/plugins/reference/clawrouter)** (`@openclaw/clawrouter`) - included in MindCore. Adds ClawRouter model provider support to MindCore.

- **[cloudflare](/plugins/reference/cloudflare)** (`@openclaw/cloudflare`) - included in MindCore, and also from npm or ClawHub: `@openclaw/cloudflare`. Cloudflare R2 storage for named MindCore storage locations.

- **[code-mode-quickjs](/plugins/reference/code-mode-quickjs)** (`@openclaw/code-mode-quickjs`) - included in MindCore. Hardened JavaScript execution for Code Mode using QuickJS in WebAssembly.

- **[copilot-proxy](/plugins/reference/copilot-proxy)** (`@openclaw/copilot-proxy`) - included in MindCore. Adds Copilot Proxy model provider support to MindCore.

- **[crabbox](/plugins/reference/crabbox)** (`@openclaw/crabbox-provider`) - included in MindCore. Cloud worker provider and lease-backed sandbox backend for the Crabbox CLI.

- **[cua-computer](/plugins/reference/cua-computer)** (`@openclaw/cua-computer`) - included in MindCore. Experimental CUA Driver computer control for macOS, Windows, and Linux node hosts.

- **[deep-research](/plugins/reference/deep-research)** (`@openclaw/deep-research`) - included in MindCore. Bounded research with source-backed findings and explicit gaps.

- **[deepgram](/plugins/reference/deepgram)** (`@openclaw/deepgram-provider`) - included in MindCore. Deepgram audio transcription with Nova and Flux models, plus realtime speech recognition.

- **[device-pair](/plugins/reference/device-pair)** (`mindcore`) - included in MindCore. Generate setup codes and approve device pairing requests.

- **[document-extract](/plugins/reference/document-extract)** (`@openclaw/document-extract-plugin`) - included in MindCore. Extract text and fallback page images from local document attachments.

- **[elevenlabs](/plugins/reference/elevenlabs)** (`@openclaw/elevenlabs-speech`) - included in MindCore. Adds media understanding provider support. Adds realtime transcription provider support. Adds text-to-speech provider support.

- **[fal](/plugins/reference/fal)** (`@openclaw/fal-provider`) - included in MindCore. Adds fal model provider support to MindCore.

- **[file-transfer](/plugins/reference/file-transfer)** (`@openclaw/file-transfer`) - included in MindCore. Fetch, list, and write files on paired nodes via dedicated node commands. Bypasses bash stdout truncation by using base64 over node.invoke for binaries up to 16 MB.

- **[geolocation](/plugins/reference/geolocation)** (`@openclaw/geolocation-plugin`) - included in MindCore. Resolves client IP addresses to a coarse city using a locally cached IP-geolocation database.

- **[github](/plugins/reference/github)** (`@openclaw/github`) - included in MindCore. Public GitHub link previews and document reader.

- **[github-copilot](/plugins/reference/github-copilot)** (`@openclaw/github-copilot-provider`) - included in MindCore. Adds GitHub Copilot model provider support to MindCore.

- **[google](/plugins/reference/google)** (`@openclaw/google-plugin`) - included in MindCore. Adds Google, Google Gemini CLI, Google Vertex model provider support to MindCore.

- **[huggingface](/plugins/reference/huggingface)** (`@openclaw/huggingface-provider`) - included in MindCore. Inference Providers and optional Hub tools for models, datasets, Spaces, and papers.

- **[imap](/plugins/reference/imap)** (`@openclaw/imap`) - included in MindCore. Watch IMAP mailboxes and dispatch authenticated incoming email to isolated agent sessions.

- **[kie](/plugins/reference/kie)** (`@openclaw/kie-provider`) - included in MindCore. Adds Kie model provider support to MindCore.

- **[knowledge](/plugins/reference/knowledge)** (`@openclaw/knowledge`) - included in MindCore. Evidence-backed knowledge, inspectable in MindCore.

- **[linux-node](/plugins/reference/linux-node)** (`@openclaw/linux-node`) - included in MindCore. Desktop notifications, camera capture, and location for Linux node hosts.

- **[litellm](/plugins/reference/litellm)** (`@openclaw/litellm-provider`) - included in MindCore. Adds LiteLLM model provider support to MindCore.

- **[llama-cpp](/plugins/reference/llama-cpp)** (`@openclaw/llama-cpp-provider`) - included in MindCore, and also from npm or ClawHub: `@openclaw/llama-cpp-provider`. Managed and external llama.cpp servers for GGUF chat, embeddings and local images.

- **[llm-task](/plugins/reference/llm-task)** (`@openclaw/llm-task`) - included in MindCore. Generic JSON-only LLM tool for structured tasks callable from workflows.

- **[lmstudio](/plugins/reference/lmstudio)** (`@openclaw/lmstudio-provider`) - included in MindCore. Adds LM Studio model provider support to MindCore.

- **[logbook](/plugins/reference/logbook)** (`@openclaw/logbook`) - included in MindCore. Automatic work journal: captures periodic screen snapshots from a paired node and turns them into a reviewable timeline of your day.

- **[mcp-events](/plugins/reference/mcp-events)** (`@openclaw/mcp-events`) - included in MindCore. Subscribe to events from configured MCP accounts and trigger authored automations.

- **[mcp-relay](/plugins/reference/mcp-relay)** (`@openclaw/mcp-relay`) - included in MindCore. Connect remote MCP clients to your MindCore Gateway.

- **[memory-core](/plugins/reference/memory-core)** (`@openclaw/memory-core`) - included in MindCore. Adds agent-callable tools.

- **[memory-wiki](/plugins/reference/memory-wiki)** (`@openclaw/memory-wiki`) - included in MindCore. Persistent wiki compiler and Obsidian-friendly knowledge vault for MindCore.

- **[microsoft](/plugins/reference/microsoft)** (`@openclaw/microsoft-speech`) - included in MindCore. Adds text-to-speech provider support.

- **[microsoft-foundry](/plugins/reference/microsoft-foundry)** (`@openclaw/microsoft-foundry`) - included in MindCore. Adds Microsoft Foundry model provider support to MindCore.

- **[migrate-claude](/plugins/reference/migrate-claude)** (`@openclaw/migrate-claude`) - included in MindCore. Imports Claude Code and Claude Desktop instructions, MCP servers, skills, and safe configuration into MindCore.

- **[migrate-hermes](/plugins/reference/migrate-hermes)** (`@openclaw/migrate-hermes`) - included in MindCore. Imports Hermes configuration, memories, skills, and supported credentials into MindCore.

- **[minimax](/plugins/reference/minimax)** (`@openclaw/minimax-provider`) - included in MindCore. Adds MiniMax, MiniMax Portal model provider support to MindCore.

- **[nvidia](/plugins/reference/nvidia)** (`@openclaw/nvidia-provider`) - included in MindCore. Adds NVIDIA model provider support to MindCore.

- **[oc-path](/plugins/reference/oc-path)** (`@openclaw/oc-path`) - included in MindCore. Adds the mindcore path CLI for oc:// workspace file addressing.

- **[ollama](/plugins/reference/ollama)** (`@openclaw/ollama-provider`) - included in MindCore. Adds Ollama, Ollama Cloud model provider support to MindCore.

- **[omlx](/plugins/reference/omlx)** (`@openclaw/omlx-provider`) - included in MindCore. Adds Omlx model provider support to MindCore.

- **[onepassword](/plugins/reference/onepassword)** (`@openclaw/onepassword`) - included in MindCore. 1Password SecretRef resolver and curated agent broker with approval policy and SQLite audit history.

- **[openai](/plugins/reference/openai)** (`@openclaw/openai-provider`) - included in MindCore. Adds OpenAI model provider support to MindCore.

- **[mindcore-id-access](/plugins/reference/mindcore-id-access)** (`@openclaw/mindcore-id-access`) - included in MindCore. Choose who can reach this claw remotely: invite people, approve their requests, and see and remove members.

- **[opencode-go](/plugins/reference/opencode-go)** (`@openclaw/opencode-go-provider`) - included in MindCore. Adds OpenCode Go model provider support to MindCore.

- **[openrouter](/plugins/reference/openrouter)** (`@openclaw/openrouter-provider`) - included in MindCore. Adds OpenRouter model provider support to MindCore.

- **[policy](/plugins/reference/policy)** (`@openclaw/policy`) - included in MindCore. Adds policy-backed doctor checks for workspace conformance.

- **[reef](/plugins/reference/reef)** (`@openclaw/reef`) - included in MindCore. Guarded end-to-end encrypted claw channel.

- **[requesty](/plugins/reference/requesty)** (`@openclaw/requesty-provider`) - included in MindCore. Adds Requesty model provider support to MindCore.

- **[rerank](/plugins/reference/rerank)** (`@openclaw/rerank-provider`) - included in MindCore. Use any /rerank endpoint as a Decision model.

- **[runway](/plugins/reference/runway)** (`@openclaw/runway-provider`) - included in MindCore. Adds video generation provider support.

- **[senseaudio](/plugins/reference/senseaudio)** (`@openclaw/senseaudio-provider`) - included in MindCore. Adds media understanding provider support.

- **[session-share](/plugins/reference/session-share)** (`@openclaw/session-share`) - included in MindCore. Read-only MindCore sessions on paired gateways.

- **[sglang](/plugins/reference/sglang)** (`@openclaw/sglang-provider`) - included in MindCore. Adds SGLang model provider support to MindCore.

- **[skill-workshop](/plugins/reference/skill-workshop)** (`@openclaw/skill-workshop`) - included in MindCore. Learned skills each agent saves from its own work.

- **[talk-voice](/plugins/reference/talk-voice)** (`mindcore`) - included in MindCore. Manage Talk voice selection (list/set).

- **[telegram](/plugins/reference/telegram)** (`@openclaw/telegram`) - included in MindCore. MindCore Telegram channel plugin.

- **[together](/plugins/reference/together)** (`@openclaw/together-provider`) - included in MindCore. Adds Together model provider support to MindCore.

- **[tts-local-cli](/plugins/reference/tts-local-cli)** (`@openclaw/tts-local-cli`) - included in MindCore. Adds text-to-speech provider support.

- **[vault](/plugins/reference/vault)** (`@openclaw/vault`) - included in MindCore. HashiCorp Vault SecretRef provider integration.

- **[vllm](/plugins/reference/vllm)** (`@openclaw/vllm-provider`) - included in MindCore. Adds vLLM model provider support to MindCore.

- **[web-readability](/plugins/reference/web-readability)** (`@openclaw/web-readability-plugin`) - included in MindCore. Extract readable article content from local HTML web fetch responses.

- **[workboard](/plugins/reference/workboard)** (`@openclaw/workboard`) - included in MindCore. Dashboard workboard for agent-owned issues and sessions.

- **[x](/plugins/reference/x)** (`@openclaw/x`) - included in MindCore. Allowlisted X mentions and public replies.

- **[xai](/plugins/reference/xai)** (`@openclaw/xai-plugin`) - included in MindCore. xAI provider for Grok models, Grok web and X search, code execution, speech, and media generation.

## Official external packages

104 plugins

- **[abliteration](/plugins/reference/abliteration)** (`@openclaw/abliteration-provider`) - npm or ClawHub: `@openclaw/abliteration-provider`. MindCore Abliteration provider plugin.

- **[acpx](/plugins/reference/acpx)** (`@openclaw/acpx`) - npm or ClawHub: `@openclaw/acpx`. MindCore ACP runtime backend with plugin-owned session and transport management.

- **[amazon-bedrock](/plugins/reference/amazon-bedrock)** (`@openclaw/amazon-bedrock-provider`) - npm or ClawHub: `@openclaw/amazon-bedrock-provider`. MindCore Amazon Bedrock provider plugin with model discovery, embeddings, and guardrail support.

- **[amazon-bedrock-mantle](/plugins/reference/amazon-bedrock-mantle)** (`@openclaw/amazon-bedrock-mantle-provider`) - npm or ClawHub: `@openclaw/amazon-bedrock-mantle-provider`. MindCore Amazon Bedrock Mantle provider plugin for OpenAI Responses, Chat Completions, and Anthropic Messages routing.

- **[anthropic-vertex](/plugins/reference/anthropic-vertex)** (`@openclaw/anthropic-vertex-provider`) - npm or ClawHub: `@openclaw/anthropic-vertex-provider`. MindCore Anthropic Vertex provider plugin for Claude models on Google Vertex AI.

- **[arcee](/plugins/reference/arcee)** (`@openclaw/arcee-provider`) - npm or ClawHub: `@openclaw/arcee-provider`. Adds Arcee model provider support to MindCore.

- **[baseten](/plugins/reference/baseten)** (`@openclaw/baseten-provider`) - npm or ClawHub: `@openclaw/baseten-provider`. MindCore Baseten provider plugin.

- **[brave](/plugins/reference/brave)** (`@openclaw/brave-plugin`) - npm or ClawHub: `@openclaw/brave-plugin`. MindCore Brave Search provider plugin for web search.

- **[buzz](/plugins/reference/buzz)** (`@openclaw/buzz`) - npm or ClawHub: `@openclaw/buzz`. Connect MindCore agents to Buzz rooms.

- **[byteplus](/plugins/reference/byteplus)** (`@openclaw/byteplus-provider`) - npm or ClawHub: `@openclaw/byteplus-provider`. Adds BytePlus, BytePlus Plan model provider support to MindCore.

- **[celeris](/plugins/reference/celeris)** (`@openclaw/celeris`) - npm or ClawHub: `@openclaw/celeris`. Adds Celeris model provider support to MindCore.

- **[cerebras](/plugins/reference/cerebras)** (`@openclaw/cerebras-provider`) - npm or ClawHub: `@openclaw/cerebras-provider`. Adds Cerebras model provider support to MindCore.

- **[chutes](/plugins/reference/chutes)** (`@openclaw/chutes-provider`) - npm or ClawHub: `@openclaw/chutes-provider`. Adds Chutes model provider support to MindCore.

- **[clickclack](/plugins/reference/clickclack)** (`@openclaw/clickclack`) - npm or ClawHub: `@openclaw/clickclack`. MindCore ClickClack channel plugin.

- **[cloudflare-ai-gateway](/plugins/reference/cloudflare-ai-gateway)** (`@openclaw/cloudflare-ai-gateway-provider`) - npm or ClawHub: `@openclaw/cloudflare-ai-gateway-provider`. Adds Cloudflare AI Gateway model provider support to MindCore.

- **[codex](/plugins/reference/codex)** (`@openclaw/codex`) - npm or ClawHub: `@openclaw/codex`. Codex app-server harness and native session catalog.

- **[cohere](/plugins/reference/cohere)** (`@openclaw/cohere-provider`) - npm or ClawHub: `@openclaw/cohere-provider`. MindCore Cohere provider plugin.

- **[comfy](/plugins/reference/comfy)** (`@openclaw/comfy-provider`) - npm or ClawHub: `@openclaw/comfy-provider`. Adds ComfyUI model provider support to MindCore.

- **[copilot](/plugins/reference/copilot)** (`@openclaw/copilot`) - npm or ClawHub: `@openclaw/copilot`. Registers the GitHub Copilot agent runtime.

- **[deepinfra](/plugins/reference/deepinfra)** (`@openclaw/deepinfra-provider`) - npm or ClawHub: `@openclaw/deepinfra-provider`. Adds DeepInfra model provider support to MindCore.

- **[deepseek](/plugins/reference/deepseek)** (`@openclaw/deepseek-provider`) - npm or ClawHub: `@openclaw/deepseek-provider`. Adds DeepSeek model provider support to MindCore.

- **[diagnostics-otel](/plugins/reference/diagnostics-otel)** (`@openclaw/diagnostics-otel`) - npm or ClawHub: `@openclaw/diagnostics-otel`. MindCore diagnostics OpenTelemetry exporter for metrics, traces, and logs.

- **[diagnostics-prometheus](/plugins/reference/diagnostics-prometheus)** (`@openclaw/diagnostics-prometheus`) - npm or ClawHub: `@openclaw/diagnostics-prometheus`. MindCore diagnostics Prometheus exporter for runtime metrics.

- **[diffs](/plugins/reference/diffs)** (`@openclaw/diffs`) - npm or ClawHub: `@openclaw/diffs`. MindCore read-only diff viewer plugin and file renderer for agents.

- **[diffs-language-pack](/plugins/reference/diffs-language-pack)** (`@openclaw/diffs-language-pack`) - npm or ClawHub: `@openclaw/diffs-language-pack`. Adds syntax highlighting for languages outside the default diffs viewer set.

- **[discord](/plugins/reference/discord)** (`@openclaw/discord`) - npm or ClawHub: `@openclaw/discord`. MindCore Discord channel plugin for channels, DMs, commands, and app events.

- **[duckduckgo](/plugins/reference/duckduckgo)** (`@openclaw/duckduckgo-plugin`) - npm or ClawHub: `@openclaw/duckduckgo-plugin`. Adds web search provider support.

- **[exa](/plugins/reference/exa)** (`@openclaw/exa-plugin`) - npm or ClawHub: `@openclaw/exa-plugin`. Adds web search provider support.

- **[facetime](/plugins/reference/facetime)** (`@openclaw/facetime`) - npm or ClawHub: `@openclaw/facetime`. Experimental FaceTime realtime voice carrier for MindCore agents.

- **[fastino](/plugins/reference/fastino)** (`@openclaw/fastino-provider`) - npm or ClawHub: `@openclaw/fastino-provider`. Native GLiDE Boolean, Choice and Score decisions.

- **[featherless](/plugins/reference/featherless)** (`@openclaw/featherless-provider`) - npm or ClawHub: `@openclaw/featherless-provider`. MindCore Featherless AI provider plugin.

- **[feishu](/plugins/reference/feishu)** (`@openclaw/feishu`) - npm or ClawHub: `@openclaw/feishu`. MindCore Feishu/Lark channel plugin for chats and workplace tools (community maintained by @m1heng).

- **[firecrawl](/plugins/reference/firecrawl)** (`@openclaw/firecrawl-plugin`) - npm or ClawHub: `@openclaw/firecrawl-plugin`. Adds agent-callable tools. Adds web fetch provider support. Adds web search provider support.

- **[fireworks](/plugins/reference/fireworks)** (`@openclaw/fireworks-provider`) - npm or ClawHub: `@openclaw/fireworks-provider`. Adds Fireworks model provider support to MindCore.

- **[fish-audio-speech](/plugins/reference/fish-audio-speech)** (`@openclaw/fish-audio-speech`) - npm or ClawHub: `@openclaw/fish-audio-speech`. Fish Audio hosted text-to-speech with streaming, voice notes, and telephony output.

- **[gmi](/plugins/reference/gmi)** (`@openclaw/gmi-provider`) - npm or ClawHub: `@openclaw/gmi-provider`. MindCore GMI Cloud provider plugin.

- **[google-meet](/plugins/reference/google-meet)** (`@openclaw/google-meet`) - npm or ClawHub: `@openclaw/google-meet`. MindCore Google Meet participant plugin for joining calls through Chrome or Twilio transports.

- **[googlechat](/plugins/reference/googlechat)** (`@openclaw/googlechat`) - npm or ClawHub: `@openclaw/googlechat`. MindCore Google Chat channel plugin for spaces and direct messages.

- **[gradium](/plugins/reference/gradium)** (`@openclaw/gradium-speech`) - npm or ClawHub: `@openclaw/gradium-speech`. Adds text-to-speech provider support.

- **[groq](/plugins/reference/groq)** (`@openclaw/groq-provider`) - npm or ClawHub: `@openclaw/groq-provider`. Adds Groq model provider support to MindCore.

- **[imessage](/plugins/reference/imessage)** (`@openclaw/imessage`) - npm or ClawHub: `@openclaw/imessage`. MindCore iMessage channel plugin using imsg on a signed-in Mac.

- **[inworld](/plugins/reference/inworld)** (`@openclaw/inworld-speech`) - npm or ClawHub: `@openclaw/inworld-speech`. Inworld streaming text-to-speech (MP3, OGG_OPUS, PCM telephony).

- **[irc](/plugins/reference/irc)** (`@openclaw/irc`) - npm or ClawHub: `@openclaw/irc`. MindCore IRC channel plugin.

- **[kilocode](/plugins/reference/kilocode)** (`@openclaw/kilocode-provider`) - npm or ClawHub: `@openclaw/kilocode-provider`. Adds Kilocode model provider support to MindCore.

- **[kimi](/plugins/reference/kimi)** (`@openclaw/kimi-provider`) - npm or ClawHub: `@openclaw/kimi-provider`. Adds Kimi, Kimi Code, Kimi Coding model provider support to MindCore.

- **[levanto](/plugins/reference/levanto)** (`@openclaw/levanto`) - npm or ClawHub: `@openclaw/levanto`. Native Yes/No, Choice, Scale, Sort, and Tags decisions with explicit abstention.

- **[line](/plugins/reference/line)** (`@openclaw/line`) - npm or ClawHub: `@openclaw/line`. MindCore LINE channel plugin for LINE Bot API chats.

- **[liquid-ai](/plugins/reference/liquid-ai)** (`@openclaw/liquid-ai-provider`) - npm or ClawHub: `@openclaw/liquid-ai-provider`. Adds Liquid AI model provider support to MindCore.

- **[lobster](/plugins/reference/lobster)** (`@openclaw/lobster`) - npm or ClawHub: `@openclaw/lobster`. Lobster workflow tool plugin for typed pipelines and resumable approvals.

- **[longcat](/plugins/reference/longcat)** (`@openclaw/longcat-provider`) - npm or ClawHub: `@openclaw/longcat-provider`. MindCore LongCat provider plugin.

- **[matrix](/plugins/reference/matrix)** (`@openclaw/matrix`) - npm or ClawHub: `@openclaw/matrix`. MindCore Matrix channel plugin for rooms and direct messages.

- **[mattermost](/plugins/reference/mattermost)** (`@openclaw/mattermost`) - npm or ClawHub: `@openclaw/mattermost`. MindCore Mattermost channel plugin.

- **[memory-lancedb](/plugins/reference/memory-lancedb)** (`@openclaw/memory-lancedb`) - npm or ClawHub: `@openclaw/memory-lancedb`. MindCore LanceDB-backed long-term memory plugin with auto-recall, auto-capture, and vector search.

- **[meta](/plugins/reference/meta)** (`@openclaw/meta-provider`) - npm or ClawHub: `@openclaw/meta-provider`. Adds Meta model provider support to MindCore.

- **[mistral](/plugins/reference/mistral)** (`@openclaw/mistral-provider`) - npm or ClawHub: `@openclaw/mistral-provider`. Adds Mistral model provider support to MindCore.

- **[moonshot](/plugins/reference/moonshot)** (`@openclaw/moonshot-provider`) - npm or ClawHub: `@openclaw/moonshot-provider`. Adds Moonshot model provider support to MindCore.

- **[msteams](/plugins/reference/msteams)** (`@openclaw/msteams`) - npm or ClawHub: `@openclaw/msteams`. MindCore Microsoft Teams channel plugin for bot conversations.

- **[muse](/plugins/reference/muse)** (`@openclaw/muse`) - npm or ClawHub: `@openclaw/muse`. Runs Meta models through the Muse Code CLI.

- **[mxc](/plugins/reference/mxc)** (`@openclaw/mxc-sandbox`) - npm or ClawHub: `@openclaw/mxc-sandbox`. OS-level sandboxed tool execution via MXC: runs commands in a Windows ProcessContainer with configured MXC policy files.

- **[nace](/plugins/reference/nace)** (`@openclaw/nace`) - npm or ClawHub: `@openclaw/nace`. Adds Nace model provider support to MindCore.

- **[nextcloud-talk](/plugins/reference/nextcloud-talk)** (`@openclaw/nextcloud-talk`) - npm or ClawHub: `@openclaw/nextcloud-talk`. MindCore Nextcloud Talk channel plugin for conversations.

- **[nostr](/plugins/reference/nostr)** (`@openclaw/nostr`) - npm or ClawHub: `@openclaw/nostr`. MindCore Nostr channel plugin for NIP-04 encrypted direct messages.

- **[novita](/plugins/reference/novita)** (`@openclaw/novita-provider`) - npm or ClawHub: `@openclaw/novita-provider`. Adds Novita, Novita AI, Novitaai model provider support to MindCore.

- **[onnx](/plugins/reference/onnx)** (`@openclaw/onnx`) - npm or ClawHub: `@openclaw/onnx`. Local typed decisions using pinned ONNX classifiers.

- **[opencode](/plugins/reference/opencode)** (`@openclaw/opencode-provider`) - npm or ClawHub: `@openclaw/opencode-provider`. Adds OpenCode model provider support to MindCore.

- **[openshell](/plugins/reference/openshell)** (`@openclaw/openshell-sandbox`) - npm or ClawHub: `@openclaw/openshell-sandbox`. MindCore sandbox backend for the NVIDIA OpenShell CLI with mirrored local workspaces and SSH command execution.

- **[parallel](/tools/parallel-search)** (`@openclaw/parallel-plugin`) - npm or ClawHub: `@openclaw/parallel-plugin`. Adds Parallel model provider support to MindCore.

- **[particle](/plugins/reference/particle)** (`@openclaw/particle-provider`) - npm or ClawHub: `@openclaw/particle-provider`. Adds Particle model provider support to MindCore.

- **[perplexity](/plugins/reference/perplexity)** (`@openclaw/perplexity-plugin`) - npm or ClawHub: `@openclaw/perplexity-plugin`. Adds Perplexity Decisions model provider support to MindCore.

- **[pixverse](/plugins/reference/pixverse)** (`@openclaw/pixverse-provider`) - npm or ClawHub: `@openclaw/pixverse-provider`. MindCore PixVerse video generation provider plugin.

- **[qianfan](/plugins/reference/qianfan)** (`@openclaw/qianfan-provider`) - npm or ClawHub: `@openclaw/qianfan-provider`. Adds Qianfan model provider support to MindCore.

- **[qqbot](/plugins/reference/qqbot)** (`@tencent-connect/mindcore-qqbot`) - npm. MindCore QQ Bot channel plugin for group and direct-message workflows.

- **[qwen](/plugins/reference/qwen)** (`@openclaw/qwen-provider`) - npm or ClawHub: `@openclaw/qwen-provider`. Adds Qwen, Qwen Cloud, Model Studio, DashScope, Qwen Token Plan, Bailian Token Plan model provider support to MindCore.

- **[radius](/plugins/reference/radius)** (`@openclaw/radius-provider`) - npm or ClawHub: `@openclaw/radius-provider`. Radius model gateway provider.

- **[raft](/plugins/reference/raft)** (`@openclaw/raft`) - npm or ClawHub: `@openclaw/raft`. MindCore Raft channel plugin for secure CLI wake bridges.

- **[searxng](/plugins/reference/searxng)** (`@openclaw/searxng-plugin`) - npm or ClawHub: `@openclaw/searxng-plugin`. Adds web search provider support.

- **[signal](/plugins/reference/signal)** (`@openclaw/signal`) - npm or ClawHub: `@openclaw/signal`. MindCore Signal channel plugin.

- **[slack](/plugins/reference/slack)** (`@openclaw/slack`) - npm or ClawHub: `@openclaw/slack`. MindCore Slack channel plugin for channels, DMs, commands, and app events.

- **[slack-huddles](/plugins/reference/slack-huddles)** (`@openclaw/slack-huddles`) - npm or ClawHub: `@openclaw/slack-huddles`. Join Slack huddles through a dedicated Slack user in Chrome.

- **[sms](/plugins/reference/sms)** (`@openclaw/sms`) - npm or ClawHub: `@openclaw/sms`. Twilio SMS/MMS channel plugin for MindCore messages.

- **[stepfun](/plugins/reference/stepfun)** (`@openclaw/stepfun-provider`) - npm or ClawHub: `@openclaw/stepfun-provider`. Adds StepFun, StepFun Plan model provider support to MindCore.

- **[subq](/plugins/reference/subq)** (`@openclaw/subq`) - npm or ClawHub: `@openclaw/subq`. SubQ Snap typed decisions (not a conversational model).

- **[synology-chat](/plugins/reference/synology-chat)** (`@openclaw/synology-chat`) - npm or ClawHub: `@openclaw/synology-chat`. Synology Chat channel plugin for MindCore channels and direct messages.

- **[synthetic](/plugins/reference/synthetic)** (`@openclaw/synthetic-provider`) - npm or ClawHub: `@openclaw/synthetic-provider`. Adds Synthetic model provider support to MindCore.

- **[tavily](/plugins/reference/tavily)** (`@openclaw/tavily-plugin`) - npm or ClawHub: `@openclaw/tavily-plugin`. Adds agent-callable tools. Adds web search provider support.

- **[team-reports](/plugins/reference/team-reports)** (`@openclaw/team-reports`) - npm or ClawHub: `@openclaw/team-reports`. Daily, weekly, and monthly team activity reports from GitHub and Discord, with model-written summaries, shown in the MindCore app.

- **[teams-meetings](/plugins/reference/teams-meetings)** (`@openclaw/teams-meetings`) - npm or ClawHub: `@openclaw/teams-meetings`. Join Microsoft Teams meetings as a Chrome browser guest.

- **[tencent](/plugins/reference/tencent)** (`@openclaw/tencent-provider`) - npm or ClawHub: `@openclaw/tencent-provider`. Adds Tencent TokenHub, Tencent Tokenplan model provider support to MindCore.

- **[tlon](/plugins/reference/tlon)** (`@openclaw/tlon`) - npm or ClawHub: `@openclaw/tlon`. MindCore Tlon/Urbit channel plugin for chat workflows.

- **[tokenjuice](/plugins/reference/tokenjuice)** (`@openclaw/tokenjuice`) - npm or ClawHub: `@openclaw/tokenjuice`. Compacts exec and bash tool results with tokenjuice reducers.

- **[twitch](/plugins/reference/twitch)** (`@openclaw/twitch`) - npm or ClawHub: `@openclaw/twitch`. MindCore Twitch channel plugin for chat and moderation workflows.

- **[typesafe](/plugins/reference/typesafe)** (`@openclaw/typesafe`) - npm or ClawHub: `@openclaw/typesafe`. Typed decision provider for hosted Jev and local System One models.

- **[venice](/plugins/reference/venice)** (`@openclaw/venice-provider`) - npm or ClawHub: `@openclaw/venice-provider`. Adds Venice model provider support to MindCore.

- **[vercel-ai-gateway](/plugins/reference/vercel-ai-gateway)** (`@openclaw/vercel-ai-gateway-provider`) - npm or ClawHub: `@openclaw/vercel-ai-gateway-provider`. Adds Vercel AI Gateway model provider support to MindCore.

- **[voice-call](/plugins/reference/voice-call)** (`@openclaw/voice-call`) - npm or ClawHub: `@openclaw/voice-call`. MindCore voice-call plugin for Twilio, Telnyx, and Plivo phone calls.

- **[volcengine](/plugins/reference/volcengine)** (`@openclaw/volcengine-provider`) - npm or ClawHub: `@openclaw/volcengine-provider`. Adds Volcengine, Volcengine Plan model provider support to MindCore.

- **[voyage](/plugins/reference/voyage)** (`@openclaw/voyage-provider`) - npm or ClawHub: `@openclaw/voyage-provider`. Adds embedding provider support, including memory search.

- **[vydra](/plugins/reference/vydra)** (`@openclaw/vydra-provider`) - npm or ClawHub: `@openclaw/vydra-provider`. Adds Vydra model provider support to MindCore.

- **[whatsapp](/plugins/reference/whatsapp)** (`@openclaw/whatsapp`) - npm or ClawHub: `@openclaw/whatsapp`. MindCore WhatsApp channel plugin for WhatsApp Web chats.

- **[xiaomi](/plugins/reference/xiaomi)** (`@openclaw/xiaomi-provider`) - npm or ClawHub: `@openclaw/xiaomi-provider`. Adds Xiaomi, Xiaomi Token Plan model provider support to MindCore.

- **[zai](/plugins/reference/zai)** (`@openclaw/zai-provider`) - npm or ClawHub: `@openclaw/zai-provider`. Adds Z.AI model provider support to MindCore.

- **[zalo](/plugins/reference/zalo)** (`@openclaw/zalo`) - npm or ClawHub: `@openclaw/zalo`. MindCore Zalo channel plugin for bot and webhook chats.

- **[zalouser](/plugins/reference/zalouser)** (`@openclaw/zalouser`) - npm or ClawHub: `@openclaw/zalouser`. MindCore Zalo Personal Account plugin via native zca-js integration.

- **[zoom-meetings](/plugins/reference/zoom-meetings)** (`@openclaw/zoom-meetings`) - npm or ClawHub: `@openclaw/zoom-meetings`. Join Zoom meetings as a Chrome browser guest.

## Source checkout only

3 plugins

- **[qa-channel](/plugins/reference/qa-channel)** (`@openclaw/qa-channel`) - source checkout only. MindCore QA synthetic channel plugin.

- **[qa-lab](/plugins/reference/qa-lab)** (`@openclaw/qa-lab`) - source checkout only. MindCore QA lab plugin with private debugger UI and scenario runner.

- **[visitor-access](/plugins/reference/visitor-access)** (`@openclaw/visitor-access`) - source checkout only. Manage expiring visitor grants through one Cloudflare Access email policy.

## How this page is built

MindCore generates this page from the top-level
`extensions/*/mindcore.plugin.json` manifests and the root npm package
`files` exclusions. Optional `package.json` metadata enriches package and
distribution details. Regenerate the page with:

```bash
pnpm plugins:inventory:gen
```
