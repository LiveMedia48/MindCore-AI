import { afterEach, describe, expect, it } from "vitest";
import type { MindCoreConfig } from "../config/types.mindcore.js";
import { resolveControlUiWebPushUrl, resolveNotificationLinkUrl } from "./control-ui-shared.js";
import { setMindCoreIdLinkOriginResolver } from "./mindcore-id/claw-origin.js";

const PATHS = [
  "chat/research/thread%2E1",
  "ask/q1",
  "approve/exec%3Aa1",
  "automations?job=nightly&run=r1",
  "?mindcoreId=approve-browser",
  "?mindcoreId=move-keys",
  "plugin?plugin=mindcore-id-access&id=access",
];
const publicOrigin = { gateway: { publicOrigin: "https://gateway.tailnet.example" } };

afterEach(() => setMindCoreIdLinkOriginResolver(undefined));

describe("notification link origin", () => {
  it.each(PATHS)("uses the claw's MindCore ID origin while remote access serves it: %s", (path) => {
    setMindCoreIdLinkOriginResolver(() => "https://studio-k7x2q.claws.example");
    expect(resolveNotificationLinkUrl(publicOrigin as MindCoreConfig, path)).toBe(
      `https://studio-k7x2q.claws.example/${path}`,
    );
  });

  it("keeps the Gateway's Control UI base path, which the loader forwards unchanged", () => {
    setMindCoreIdLinkOriginResolver(() => "https://studio-k7x2q.claws.example");
    const cfg = { gateway: { controlUi: { basePath: "/operator/" } } } as MindCoreConfig;
    expect(resolveNotificationLinkUrl(cfg, "ask/q1")).toBe(
      "https://studio-k7x2q.claws.example/operator/ask/q1",
    );
  });

  it.each(PATHS)(
    "falls back to gateway.publicOrigin when remote access is not serving: %s",
    (path) => {
      setMindCoreIdLinkOriginResolver(() => undefined);
      expect(resolveNotificationLinkUrl(publicOrigin as MindCoreConfig, path)).toBe(
        `https://gateway.tailnet.example/${path}`,
      );
    },
  );

  it("has no link without either origin", () => {
    expect(resolveNotificationLinkUrl({} as MindCoreConfig, "ask/q1")).toBeUndefined();
  });

  it("opens Web Push in the subscribing browser; loader browsers get no Gateway handoff", () => {
    const cfg = publicOrigin as MindCoreConfig;
    expect(resolveControlUiWebPushUrl(cfg, "ask/q1")).toBe(
      "ask/q1#gatewayUrl=wss%3A%2F%2Fgateway.tailnet.example",
    );
    expect(resolveControlUiWebPushUrl(cfg, "ask/q1", true)).toBe("ask/q1");
  });
});
