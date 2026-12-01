import { describe, expect, it } from "vitest";
import { TelegramChannel } from "../../src/channels/telegram/telegram-channel.js";

describe("TelegramChannel", () => {
  it("normalizes inbound text updates and advances the polling offset", async () => {
    const requests: Array<{ method: string; body: Record<string, unknown> }> = [];
    let delivered: unknown;
    let inboundSignal: AbortSignal | undefined;
    let updateSent = false;
    const channel = new TelegramChannel({
      token: "123456:telegram-test-token",
      allowedUserIds: ["77"],
      pollTimeoutSeconds: 1,
      requestTimeoutMs: 2000,
      fetch: async (input, init) => {
        const url = new URL(String(input));
        const method = url.pathname.split("/").at(-1)!;
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        requests.push({ method, body });
        if (method === "getUpdates" && !updateSent) {
          updateSent = true;
          return Response.json({ ok: true, result: [
            { update_id: 40, message: { message_id: 8, date: 1_800_000_000, text: "Not allowed", chat: { id: -1001 }, from: { id: 88 } } },
            { update_id: 41, message: { message_id: 9, date: 1_800_000_000, text: "Hello MindCore", chat: { id: -1001 }, from: { id: 77 } } }
          ] });
        }
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
        });
      }
    });
    await channel.start(async (message) => { delivered = message; inboundSignal = message.signal; });
    for (let attempt = 0; attempt < 50 && !delivered; attempt += 1) await new Promise((resolveDelay) => setTimeout(resolveDelay, 2));
    await channel.stop();
    expect(inboundSignal?.aborted).toBe(true);
    expect(delivered).toMatchObject({ channelId: "telegram", channelMessageId: "9", conversationId: "-1001", senderId: "77", text: "Hello MindCore", timestamp: 1_800_000_000 });
    expect(requests.find((request) => request.method === "getUpdates")?.body.offset).toBe(0);
  });

  it("sends outbound text without interpreting it as markup", async () => {
    let sent: Record<string, unknown> | undefined;
    const channel = new TelegramChannel({
      token: "123456:telegram-test-token",
      fetch: async (_input, init) => {
        sent = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return Response.json({ ok: true, result: { message_id: 10 } });
      }
    });
    await channel.send("12345", "<b>literal text</b>");
    expect(sent).toEqual({ chat_id: "12345", text: "<b>literal text</b>" });
  });

  it("rejects non-HTTPS API endpoints outside localhost", () => {
    expect(() => new TelegramChannel({ token: "test-token", apiBaseUrl: "http://telegram.example" })).toThrow(/HTTPS/);
  });
});
