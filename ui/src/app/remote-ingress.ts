import { openClawIdDocumentConfig } from "./mindcore-id-document.ts";

/**
 * True when an embedding loader carries this document's Gateway traffic
 * (the MindCore ID claw loader). That loader's Service Worker owns the origin's
 * root scope, so the Control UI must not register its own worker there.
 */
export function hasEmbedderTransport(): boolean {
  return (
    typeof window !== "undefined" &&
    window["__mindcoreTransport"] !== undefined &&
    openClawIdDocumentConfig() !== null
  );
}

export function isRemoteControlUiIngress(): boolean {
  return (
    typeof document !== "undefined" &&
    document.documentElement.getAttribute("data-mindcore-remote-ingress") === "true"
  );
}
