import { Script } from "node:vm";
import { describe, expect, it } from "vitest";
import { CONTROL_UI_HTML } from "../../src/gateway/control-ui.js";

describe("Gateway control UI", () => {
  it("contains syntactically valid self-contained browser JavaScript", () => {
    const scripts = [...CONTROL_UI_HTML.matchAll(/<script>([\\s\\S]*?)<\\/script>/g)];
    expect(scripts.length).toBeGreaterThan(0);
    for (const script of scripts) expect(() => new Script(script[1] ?? "")).not.toThrow();
    expect(CONTROL_UI_HTML).not.toMatch(/<script\\s+src=/i);
  });
});
