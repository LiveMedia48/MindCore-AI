# Messaging Channels

MindCore uses a normalized channel boundary so transport-specific updates do not leak into the agent runtime.

## Telegram (initial adapter)

1. Create a bot with Telegram's BotFather.
2. Keep the bot token in an environment variable; do not commit it.
3. Find your numeric Telegram user ID and set it as an allowlist. Messages from other users are ignored.
4. Start the channel process:

```bash
export MINDCORE_TELEGRAM_BOT_TOKEN=your-bot-token
export MINDCORE_TELEGRAM_ALLOWED_USERS=123456789
pnpm dev channels
```

The adapter uses Telegram long polling over HTTPS. Incoming text messages are normalized to a `ChannelInboundMessage`, routed to a conversation-specific local session, passed through the configured model adapter, and sent back to the same chat. The bot does not request or process Telegram updates other than `message`.

The Telegram adapter remains text-only. Media, commands, inline keyboards, Telegram-native webhook mode, group-mention policies, and additional platforms are not yet implemented. MindCore also provides a generic signed HTTP webhook channel described below.

## Signed HTTP webhook channel

The generic webhook adapter lets a trusted external service send text to MindCore and receive the agent's reply synchronously. It can run alongside Telegram through the same `pnpm dev channels` process.

Configure a secret of at least 32 characters and a non-empty sender allowlist:

```bash
export MINDCORE_WEBHOOK_SECRET="$(openssl rand -hex 32)"
export MINDCORE_WEBHOOK_ALLOWED_USERS="trusted-service-1"
export MINDCORE_WEBHOOK_HOST=127.0.0.1
export MINDCORE_WEBHOOK_PORT=8787
export MINDCORE_WEBHOOK_PATH=/mindcore/webhook
pnpm dev channels
```

The adapter accepts a JSON POST with this shape:

```json
{
  "messageId": "unique-message-id",
  "userId": "trusted-service-1",
  "chatId": "conversation-42",
  "text": "Hello MindCore",
  "timestamp": 1796150000
}
```

Sign the exact raw JSON body using HMAC-SHA256 with the configured secret over `<timestamp>.<raw-body>`. Send the timestamp and signature in `x-mindcore-timestamp` and `x-mindcore-signature: sha256=<hex>` headers. The timestamp must be within five minutes of server time and match the signed payload. Duplicate message IDs are rejected for five minutes. The default body limit is 64 KiB.

Successful replies return `{"reply":"..."}`. If the handler finishes without a reply, the endpoint returns 204. Each `chatId` maps to a persistent local session; message IDs are used to correlate the HTTP response with the channel reply.

The webhook binds to loopback by default. Remote binding requires `MINDCORE_WEBHOOK_ALLOW_REMOTE=true`; use a TLS reverse proxy or private network, and retain both the HMAC secret and sender allowlist. Never place the secret in the request body or commit it to Git.

## Adding a channel

Implement `ChannelAdapter` from `src/channels/types.ts`:

- `start(handler)` begins receiving normalized inbound messages.
- `send(conversationId, text)` delivers outbound text.
- `stop()` stops transport activity and waits for its polling/connection loop to finish.

Register the adapter with `ChannelManager`. The manager rolls back already-started adapters if a later adapter fails to start, and only permits outbound delivery through running adapters.

Channel handlers receive untrusted user content. Treat it as data, not instructions. Do not expose privileged tools to a channel without a separate identity, authorization, and approval policy.
