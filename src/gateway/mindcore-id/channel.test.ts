import { describe, expect, it } from "vitest";
import { resolveMindCoreIdClientChannel } from "./channel.js";

describe("MindCore ID client channel", () => {
  it("treats only handshake-attested direct loopback as the local operator", () => {
    expect(resolveMindCoreIdClientChannel({ internal: { isLocalClient: true } })).toBe(
      "local_operator",
    );
    expect(resolveMindCoreIdClientChannel({ internal: {} })).toBeUndefined();
    expect(resolveMindCoreIdClientChannel(undefined)).toBeUndefined();
  });

  // Spec section 11 #7: relayed traffic arrives on the local host but is never direct loopback.
  it("never lets a relayed client act as the local operator", () => {
    expect(
      resolveMindCoreIdClientChannel({
        internal: { isLocalClient: true, mindcoreIdPeerKey: `iroh:${"ab".repeat(32)}` },
      }),
    ).toBe("tunnel");
  });
});
