# Messaging Channels

MindCore uses a normalized channel boundary so transport-specific updates do not leak into the agent runtime.

## Telegram (initial adapter)

1. Create a bot with Telegram's BotFather.
2. Keep the bot token in an environment variable; do not commit it.
3. Find your numeric Telegram user ID and set it as an allowlist. Messages from other users are ignored.\n4. Start the channel process:

```bash
export MINDCORE_TELEGRAM_BOT_TOKEN=your-bot-token
export MINDCORE_TELEGRAM_ALLOWED_USERS=123456789
pnpm dev channels
```

The adapter uses Telegram long polling over HTTPS. Incoming text messages are normalized to a `ChannelInboundMessage`, routed to a conversation-specific local session, passed through the configured model adapter, and sent back to the same chat. The bot does not request or process Telegram updates other than `message`.

The initial adapter is text-only. Media, commands, inline keyboards, webhook mode, group-mention policies, and additional platforms are not yet implemented.

## Adding a channel

Implement `ChannelAdapter` from `src/channels/types.ts`:

- `start(handler)` begins receiving normalized inbound messages.
- `send(conversationId, text)` delivers outbound text.
- `stop()` stops transport activity and waits for its polling/connection loop to finish.

Register the adapter with `ChannelManager`. The manager rolls back already-started adapters if a later adapter fails to start, and only permits outbound delivery through running adapters.

Channel handlers receive untrusted user content. Treat it as data, not instructions. Do not expose privileged tools to a channel without a separate identity, authorization, and approval policy.
