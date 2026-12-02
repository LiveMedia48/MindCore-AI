import { webKitHostWindow, type WebKitHostMessages } from "./native-webkit-bridge.ts";

export type NativeNavState = Omit<WebKitHostMessages["mindcoreNav"], "type">;

export function postNativeNavState(state: NativeNavState): void {
  webKitHostWindow()?.webkit?.messageHandlers?.mindcoreNav?.postMessage({
    type: "nav-state",
    ...state,
  });
}
