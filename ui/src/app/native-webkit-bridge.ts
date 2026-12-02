export type WebKitHostMessages = {
  mindcoreLink: { type: "open-link"; url: string; target: "external" };
  mindcoreUpdate: { type: "start-update" };
  mindcoreNav: { type: "nav-state"; collapsed: boolean; width: number };
  mindcoreWindowDrag: { type: "window-drag" };
  mindcoreGateways:
    | {
        type: "select" | "open-window" | "set-primary" | "reconnect" | "reconnect-cancel";
        id: string;
      }
    | { type: "open-settings" };
  mindcoreNotifications:
    | { type: "status" | "request-permission" | "send-test" }
    | {
        type: "background-session-completed";
        runId: string;
        path: string;
        search?: string;
      };
};

type WebKitMessageHandler<Message> = {
  postMessage(message: Message): void;
};

type WebKitHostWindow = Window & {
  webkit?: {
    messageHandlers?: {
      [Name in keyof WebKitHostMessages]?: WebKitMessageHandler<WebKitHostMessages[Name]>;
    } & {
      /** Presents the Gateway-issued login and returns its callback to this app document. */
      mindcoreIdSignIn?: {
        postMessage(message: { authorizationUrl: string }): Promise<{
          state: string;
          code: string | null;
          error: string | null;
        }>;
      };
    };
  };
};

export function webKitHostWindow(): WebKitHostWindow | undefined {
  // SAFETY: WebKit owns this optional ambient bridge and the mapped contract narrows every handler.
  return typeof window === "undefined" ? undefined : (window as WebKitHostWindow);
}
