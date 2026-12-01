import { Script } from "node:vm";
import { describe, expect, it } from "vitest";
import { CONTROL_UI_HTML } from "../../src/gateway/control-ui.js";

describe("Gateway control UI", () => {
  it("contains syntactically valid self-contained browser JavaScript", () => {
    const start = CONTROL_UI_HTML.indexOf("<script>");
    const end = CONTROL_UI_HTML.indexOf("</script>", start);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const script = CONTROL_UI_HTML.slice(start + "<script>".length, end);
    expect(() => new Script(script)).not.toThrow();
    expect(CONTROL_UI_HTML.includes("<script src=")).toBe(false);
  });
});
