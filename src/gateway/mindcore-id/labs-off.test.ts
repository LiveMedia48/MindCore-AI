// With the Labs switch off, the mindcoreId.* methods answer nothing about the claw,
// even to the direct-loopback operator and even when a linked claw record exists.
import { describe, expect, it } from "vitest";
import type { GatewayMindCoreIdConfig } from "../../config/types.gateway.js";
import { mindcoreIdHandlers } from "../server-methods/mindcore-id.js";
import type { GatewayRequestHandlerOptions } from "../server-methods/types.js";
import { linkedClaw, serviceFor } from "./mindcore-id.test-support.js";

const loopback = { internal: { isLocalClient: true } };

describe.each<[string, GatewayMindCoreIdConfig | undefined]>([
  ["absent", undefined],
  ["explicitly off", { enabled: false }],
])("MindCore ID methods with the Labs switch %s", (_label, config) => {
  it("refuses people and every authority action and reports no link", async () => {
    const claw = await linkedClaw();
    // serviceFor defaults to enabled; an empty block is the absent switch.
    const { service } = serviceFor(claw.authority, config ?? {});
    const call = async (method: string, params: Record<string, unknown> = {}) => {
      let response: { ok: boolean; payload?: Record<string, unknown> } | undefined;
      await mindcoreIdHandlers[method]!({
        params,
        client: loopback,
        respond: (ok: boolean, payload?: Record<string, unknown>) => {
          response = { ok, payload };
        },
        context: {
          mindcoreIdService: service,
          getRuntimeConfig: () => ({ gateway: { mindcoreId: config } }),
        },
      } as unknown as GatewayRequestHandlerOptions);
      return response!;
    };

    for (const action of ["check_name", "prepare", "commit", "publish", "submit", "device_mail"]) {
      expect((await call("mindcoreId.authority", { action })).ok, action).toBe(false);
    }
    expect((await call("mindcoreId.people")).ok).toBe(false);
    for (const action of ["device_begin", "device_poll"]) {
      expect((await call("mindcoreId.account", { action })).ok, action).toBe(false);
    }
    expect((await call("mindcoreId.status")).payload).toMatchObject({
      status: { state: "off" },
      link: { linked: false },
      owner: false,
    });
  });
});
