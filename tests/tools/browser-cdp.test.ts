import { describe, expect, it } from "vitest";
import { validateBrowserEndpoint, validateNavigationUrl } from "../../src/tools/browser-cdp.js";

describe("browser CDP safety validation", () => {
  it("accepts local HTTP debugging endpoints", () => {
    expect(validateBrowserEndpoint("http://127.0.0.1:9222").port).toBe("9222");
    expect(validateBrowserEndpoint("http://localhost:9222").hostname).toBe("localhost");
  });

  it("rejects remote debugging endpoints and embedded credentials", () => {
    expect(() => validateBrowserEndpoint("https://example.com")).toThrow(/localhost/);
    expect(() => validateBrowserEndpoint("http://user:pass@127.0.0.1:9222")).toThrow(/Credentials/);
    expect(() => validateBrowserEndpoint("file:///tmp/browser")).toThrow(/HTTP or HTTPS/);
  });

  it("allows only absolute HTTP and HTTPS navigation URLs", () => {
    expect(validateNavigationUrl("https://example.com/path").protocol).toBe("https:");
    expect(validateNavigationUrl("http://127.0.0.1:3000").hostname).toBe("127.0.0.1");
    expect(() => validateNavigationUrl("javascript:alert(1)")).toThrow(/HTTP and HTTPS/);
    expect(() => validateNavigationUrl("file:///etc/passwd")).toThrow(/HTTP and HTTPS/);
    expect(() => validateNavigationUrl("https://user:pass@example.com")).toThrow(/credentials/);
  });
});
