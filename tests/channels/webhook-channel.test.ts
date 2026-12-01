import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { WebhookChannel } from "../../src/channels/webhook-channel.js";

const channels: WebhookChannel[] = [];
afterEach(async () => { await Promise.all(channels.splice(0).map((channel) => channel.stop())); });

function sign(secret: string, timestamp: string, body: string): string {
  return "sha256=" + createHmac("sha256", secret).update(timestamp + ".").update(body).digest("hex");
}

function payload(messageId: string, userId = "trusted-user", timestamp = Math.floor(Date.now() / 1000)) {
  return { messageId, userId, chatId: "chat-42", text: "hello webhook", timestamp };
}

async function startChannel(secret = "s".repeat(40)): Promise<{ channel: WebhookChannel; base: string; secret: string }> {
  const channel = new WebhookChannel({ secret, allowedUserIds: ["trusted-user"], host: "127.0.0.1", port: 0, requestTimeoutMs: 5_000 });
  channels.push(channel);
  await channel.start(async (message) => {
    await channel.send(message.conversationId, "webhook reply");
  });
  const address = channel.address!;
  return { channel, base: `http://127.0.0.1:${address.port}`, secret };
}

describe("WebhookChannel", () => {
  it("verifies signed messages and returns the channel reply", async () => {
    const { channel, secret } = await startChannel();
    let inbound: unknown;
    // Replace the handler on a fresh channel so this test can inspect the normalized message.
    await channel.stop();
    const inspected = new WebhookChannel({ secret, allowedUserIds: ["trusted-user"], host: "127.0.0.1", port: 0 });
    channels.push(inspected);
    await inspected.start(async (message) => {
      inbound = message;
      await inspected.send(message.conversationId, "webhook reply");
    });
    const address = inspected.address!;
    const timestamp = String(Math.floor(Date.now() / 1000));
    const body = JSON.stringify(payload("message-1", "trusted-user", Number(timestamp)));
    const response = await fetch(`http://127.0.0.1:${address.port}/mindcore/webhook`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-mindcore-timestamp": timestamp, "x-mindcore-signature": sign(secret, timestamp, body) },
      body
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ reply: "webhook reply" });
    expect(inbound).toMatchObject({ channelId: "webhook", channelMessageId: "message-1", conversationId: "message-1", senderId: "trusted-user", text: "hello webhook", metadata: { chatId: "chat-42", sessionId: "webhook-chat-42" } });
  });

  it("rejects bad signatures, stale timestamps, unauthorized users, and replayed messages", async () => {
    const { base, secret } = await startChannel();
    const url = base + "/mindcore/webhook";
    const now = Math.floor(Date.now() / 1000);
    const timestamp = String(now);
    const raw = JSON.stringify(payload("bad-signature"));
    const bad = await fetch(url, { method: "POST", headers: { "content-type": "application/json", "x-mindcore-timestamp": timestamp, "x-mindcore-signature": "sha256=" + "0".repeat(64) }, body: raw });
    expect(bad.status).toBe(401);

    const staleTimestamp = String(now - 600);
    const staleBody = JSON.stringify(payload("stale", "trusted-user", now - 600));
    const stale = await fetch(url, { method: "POST", headers: { "content-type": "application/json", "x-mindcore-timestamp": staleTimestamp, "x-mindcore-signature": sign(secret, staleTimestamp, staleBody) }, body: staleBody });
    expect(stale.status).toBe(401);

    const mismatchedBody = JSON.stringify(payload("mismatch", "trusted-user", now - 1));
    const mismatched = await fetch(url, { method: "POST", headers: { "content-type": "application/json", "x-mindcore-timestamp": timestamp, "x-mindcore-signature": sign(secret, timestamp, mismatchedBody) }, body: mismatchedBody });
    expect(mismatched.status).toBe(401);

    const deniedBody = JSON.stringify(payload("denied", "other-user", now));
    const denied = await fetch(url, { method: "POST", headers: { "content-type": "application/json", "x-mindcore-timestamp": timestamp, "x-mindcore-signature": sign(secret, timestamp, deniedBody) }, body: deniedBody });
    expect(denied.status).toBe(403);

    const replayBody = JSON.stringify(payload("replay", "trusted-user", now));
    const headers = { "content-type": "application/json", "x-mindcore-timestamp": timestamp, "x-mindcore-signature": sign(secret, timestamp, replayBody) };
    expect((await fetch(url, { method: "POST", headers, body: replayBody })).status).toBe(200);
    expect((await fetch(url, { method: "POST", headers, body: replayBody })).status).toBe(409);
  });

  it("requires a long secret, sender allowlist, and explicit remote binding opt-in", () => {
    expect(() => new WebhookChannel({ secret: "short", allowedUserIds: ["trusted-user"] })).toThrow(/32 to 512/);
    expect(() => new WebhookChannel({ secret: "s".repeat(40), allowedUserIds: [] })).toThrow(/non-empty allowlist/);
    expect(() => new WebhookChannel({ secret: "s".repeat(40), allowedUserIds: ["trusted-user"], host: "0.0.0.0" })).toThrow(/Remote webhook binding/);
  });
});
