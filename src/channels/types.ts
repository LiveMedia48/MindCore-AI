export interface ChannelInboundMessage {
  channelId: string;
  channelMessageId: string;
  conversationId: string;
  senderId: string;
  text: string;
  timestamp: number;
  signal?: AbortSignal;
  metadata?: Record<string, unknown>;
}

export type ChannelMessageHandler = (message: ChannelInboundMessage) => void | Promise<void>;

export interface ChannelAdapter {
  readonly id: string;
  start(handler: ChannelMessageHandler): Promise<void>;
  stop(): Promise<void>;
  send(conversationId: string, text: string): Promise<void>;
}
