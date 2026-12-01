import type { ChannelAdapter, ChannelInboundMessage, ChannelMessageHandler } from "./types.js";

export class ChannelManager {
  readonly #channels = new Map<string, ChannelAdapter>();
  readonly #started: ChannelAdapter[] = [];

  register(channel: ChannelAdapter): void {
    if (!/^[a-z][a-z0-9-]{1,31}$/.test(channel.id)) throw new Error(`Invalid channel id: ${channel.id}`);
    if (this.#channels.has(channel.id)) throw new Error(`Channel already registered: ${channel.id}`);
    this.#channels.set(channel.id, channel);
  }

  list(): string[] { return [...this.#channels.keys()]; }

  async startAll(handler: ChannelMessageHandler): Promise<void> {
    if (this.#started.length) throw new Error("Channels are already started");
    try {
      for (const channel of this.#channels.values()) {
        try {
          await channel.start(handler);
          this.#started.push(channel);
        } catch (error) {
          try { await channel.stop(); } catch (cleanupError) {
            throw new AggregateError([error, cleanupError], `Channel ${channel.id} failed to start and clean up`);
          }
          throw error;
        }
      }
    } catch (error) {
      const cleanupErrors: unknown[] = [];
      for (const channel of this.#started.splice(0).reverse()) {
        try { await channel.stop(); } catch (cleanupError) { cleanupErrors.push(cleanupError); }
      }
      if (cleanupErrors.length) throw new AggregateError([error, ...cleanupErrors], "Channel startup failed and rollback was incomplete");
      throw error;
    }
  }

  async stopAll(): Promise<void> {
    const errors: unknown[] = [];
    for (const channel of this.#started.splice(0).reverse()) {
      try { await channel.stop(); } catch (error) { errors.push(error); }
    }
    if (errors.length) throw new AggregateError(errors, "One or more channels failed to stop");
  }

  async send(channelId: string, conversationId: string, text: string): Promise<void> {
    const channel = this.#channels.get(channelId);
    if (!channel) throw new Error(`Unknown channel: ${channelId}`);
    if (!this.#started.includes(channel)) throw new Error(`Channel is not running: ${channelId}`);
    if (!text.trim()) throw new Error("Cannot send an empty channel message");
    await channel.send(conversationId, text);
  }
}
