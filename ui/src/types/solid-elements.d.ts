import type { JSX } from "@solidjs/web";
import type { ControlUiSessionPullRequest } from "../../../src/gateway/control-ui-contract.js";
import type { ControlUiSurfaceProps } from "../../../src/plugin-sdk/control-ui.js";
import type { ClawHubRecommendation } from "../../../src/shared/clawhub-recommendations.js";
import type { ApplicationGateway } from "../app/gateway.ts";
import type { LobsterPetProps } from "../components/lobster-pet-contract.ts";
import type { MascotMood } from "../components/mascot-pose.ts";
import type { MessageActionDetails } from "../pages/chat/components/chat-message-markdown.types.ts";
export type { JSX } from "@solidjs/web";

// Keep ambient tag contracts independent of renderer modules: SDK declarations include this file.
type LegacyAttributes<T extends HTMLElement> = JSX.HTMLAttributes<T> & JSX.Properties<T>;
type DockElementAttributes = JSX.HTMLAttributes<HTMLElement> & {
  [key: `prop:${string}`]: unknown;
};
type Tooltip = HTMLElementTagNameMap["mindcore-tooltip"];

export type ElementProperties<T> = { [Key in keyof T as `prop:${string & Key}`]?: T[Key] };
type ChatCiProperties = {
  gateway?: ApplicationGateway;
  pullRequest?: ControlUiSessionPullRequest;
  sessionKey: string;
  presented: boolean;
  inline?: boolean;
  // Match the native menu registry without pulling renderer modules into SDK declarations.
  controls?: {
    readonly elements: ReadonlySet<HTMLElement>;
    ref(this: void): (element: HTMLElement) => void;
  };
};
type PluginViewProperties = {
  [Surface in keyof ControlUiSurfaceProps]: {
    "prop:surface": Surface;
    "prop:props": ControlUiSurfaceProps[Surface];
  };
}[keyof ControlUiSurfaceProps];

declare module "@solidjs/web" {
  namespace JSX {
    interface EventHandlersElement<T> {
      "onMindcore-composer-dismiss-invocations"?: EventHandlerUnion<T, CustomEvent>;
    }
    interface ExplicitProperties {
      messageActions: MessageActionDetails | null | undefined;
    }
    interface IntrinsicElements {
      "mindcore-activity-page": HTMLAttributes<HTMLElement>;
      "mindcore-cron-scratch-editor": HTMLAttributes<HTMLElement>;
      "mindcore-ip-location": HTMLAttributes<HTMLElement>;
      "mindcore-home-session": HTMLAttributes<HTMLElement>;
      "mindcore-session-owner-chip": HTMLAttributes<HTMLElement> & {
        size?: "row" | "header";
        attribution?: "created" | "owned" | "archived";
      };
      "mindcore-elapsed-time": HTMLAttributes<HTMLElement>;
      "mindcore-chat-tool-output": HTMLAttributes<HTMLElement>;
      "mindcore-chat-sent-comments": HTMLAttributes<HTMLElement>;
      "mindcore-chat-sources": HTMLAttributes<HTMLElement>;
      "mindcore-chat-summary-automations": HTMLAttributes<HTMLElement>;
      "mindcore-chat-details-progress": HTMLAttributes<HTMLElement>;
      "mindcore-microphone-activity": HTMLAttributes<HTMLElement>;
      "mindcore-chat-tool-content": HTMLAttributes<HTMLElement>;
      "mindcore-chat-tool-raw": HTMLAttributes<HTMLElement>;
      "mindcore-chat-tool-outcome": HTMLAttributes<HTMLElement>;
      "mindcore-chat-tool-card": HTMLAttributes<HTMLElement>;
      "mindcore-chat-tool-icon": HTMLAttributes<HTMLElement>;
      "mindcore-chat-tool-reviews": HTMLAttributes<HTMLElement>;
      "mindcore-chat-tool-review-outcome": HTMLAttributes<HTMLElement>;
      "mindcore-custodian-setup-card": HTMLAttributes<HTMLElement>;
      "mindcore-agent-memory-panel": HTMLAttributes<HTMLElement>;
      "mindcore-chat-ci-details": HTMLAttributes<HTMLElement> &
        ElementProperties<ChatCiProperties & { menuControls?: boolean }>;
      "mindcore-chat-ci-automation": HTMLAttributes<HTMLElement> &
        ElementProperties<ChatCiProperties & { sessionId: string; menuPresentation?: boolean }>;
      "mindcore-panel-empty-state": HTMLAttributes<HTMLElement>;
      "mindcore-panel-loading-skeleton": HTMLAttributes<HTMLElement> & {
        compact?: string;
        overlay?: string;
      };
      "mindcore-terminal-panel": DockElementAttributes & { fullscreen?: boolean };
      "mindcore-browser-panel": DockElementAttributes;
      "mindcore-link-reader-panel": DockElementAttributes;
      "mindcore-appearance-background": HTMLAttributes<HTMLElement>;
      "mindcore-config-page": HTMLAttributes<HTMLElement>;
      "mindcore-sidebar-update-card": HTMLAttributes<HTMLElement>;
      "mindcore-native-chrome-setup": HTMLAttributes<HTMLElement>;
      "mindcore-theme-brand-icon": HTMLAttributes<HTMLElement>;
      "mindcore-mcp-app-resources": HTMLAttributes<HTMLElement>;
      "mindcore-mcp-app-context-strip": HTMLAttributes<HTMLElement>;
      "mindcore-mcp-app-panel": HTMLAttributes<HTMLElement>;
      "mindcore-meeting-capture-settings": HTMLAttributes<HTMLElement>;
      "mindcore-session-storage-settings": HTMLAttributes<HTMLElement>;
      "mindcore-talk-settings": HTMLAttributes<HTMLElement>;
      "mindcore-memory-settings": HTMLAttributes<HTMLElement>;
      "mindcore-memory-memories": HTMLAttributes<HTMLElement>;
      "mindcore-modal-actions": HTMLAttributes<HTMLElement>;
      "mindcore-templates-explore": HTMLAttributes<HTMLElement> & {
        "prop:onSelect"?: (
          entry: import("../pages/agents-home/templates-catalog-client.ts").TemplateCatalogEntry,
        ) => void;
      };
      "mindcore-templates-catalog-dialog": HTMLAttributes<HTMLElement>;
      "mindcore-github-identity": HTMLAttributes<HTMLElement>;
      "mindcore-chat-permission-card": HTMLAttributes<HTMLElement>;
      "mindcore-chat-run-failure-notice": HTMLAttributes<HTMLElement>;
      "mindcore-chat-retry-status": HTMLAttributes<HTMLElement>;
      "mindcore-session-diff-menu": HTMLAttributes<HTMLElement>;
      "mindcore-mcp-servers-card": HTMLAttributes<HTMLElement>;
      "mindcore-mcp-app-catalog": HTMLAttributes<HTMLElement> & { surface?: string };
      "mindcore-update-run-view": HTMLAttributes<HTMLElement>;
      "mindcore-plugins-page": HTMLAttributes<HTMLElement>;
      "mindcore-dashboards-page": HTMLAttributes<HTMLElement>;
      "mindcore-lobster-pet": HTMLAttributes<HTMLElement> & ElementProperties<LobsterPetProps>;
      // Each caller validates the picker option/callback pairing before the DOM boundary.
      "mindcore-select-picker": HTMLAttributes<HTMLElementTagNameMap["mindcore-select-picker"]> & {
        "prop:params": unknown;
      };
      "mindcore-plugin-view": HTMLAttributes<HTMLElement> &
        PluginViewProperties & {
          "prop:defaultView": unknown;
          "prop:replacementCompanion"?: unknown;
          "prop:presented": boolean;
        };
      "mindcore-message-reaction-picker": HTMLAttributes<HTMLElement>;
      "mindcore-chat-clawhub-card": HTMLAttributes<HTMLElement> & {
        "prop:recommendation"?: ClawHubRecommendation;
        "prop:agentId"?: string;
      };
      "resizable-divider": Omit<HTMLAttributes<HTMLElement>, "onResize"> & {
        "prop:orientation"?: "horizontal" | "vertical";
        "prop:label": string;
        "prop:splitRatio": number;
        "prop:minRatio": number;
        "prop:maxRatio": number;
        "prop:measureRatio"?: () => number;
        "prop:measureSize"?: () => number;
        onResize: (event: CustomEvent<{ splitRatio: number }>) => void;
        "onResize-end"?: () => void;
      };
      "mindcore-tooltip": HTMLAttributes<Tooltip> & {
        "prop:content"?: Tooltip["content"];
        "prop:describe"?: Tooltip["describe"];
        "prop:descriptionTarget"?: Tooltip["descriptionTarget"];
        "prop:pointerThrough"?: Tooltip["pointerThrough"];
        "prop:openOnClick"?: Tooltip["openOnClick"];
        "prop:disabled"?: Tooltip["disabled"];
        "prop:anchor"?: Tooltip["anchor"];
        "prop:placement"?: Tooltip["placement"];
        "prop:closeDelay"?: Tooltip["closeDelay"];
        "prop:hoverDismissDelay"?: Tooltip["hoverDismissDelay"];
        "prop:delay"?: Tooltip["delay"];
        "prop:autoSize"?: Tooltip["autoSize"];
        content?: string;
        disabled?: boolean;
        placement?: Tooltip["placement"];
        "open-on-click"?: boolean;
        "auto-size"?: boolean;
      };
      "mindcore-viewer-facepile": HTMLAttributes<
        HTMLElementTagNameMap["mindcore-viewer-facepile"]
      > &
        ElementProperties<
          Pick<
            HTMLElementTagNameMap["mindcore-viewer-facepile"],
            | "staticParticipants"
            | "staticUsers"
            | "presencePayload"
            | "selfUser"
            | "selfInstanceId"
            | "sessionKey"
            | "excludeIdentities"
            | "totalCount"
            | "maxVisible"
            | "overflowInSlots"
            | "personActivity"
          >
        > & { variant?: "session" };
      "mindcore-viewer-avatar": HTMLAttributes<HTMLElementTagNameMap["mindcore-viewer-avatar"]> &
        ElementProperties<
          Pick<
            HTMLElementTagNameMap["mindcore-viewer-avatar"],
            "identity" | "user" | "markAsViewer"
          >
        > & { variant?: HTMLElementTagNameMap["mindcore-viewer-avatar"]["variant"] };
      "mindcore-link-reader-hovercard-provider": HTMLAttributes<
        HTMLElementTagNameMap["mindcore-link-reader-hovercard-provider"]
      > &
        ElementProperties<
          Pick<
            HTMLElementTagNameMap["mindcore-link-reader-hovercard-provider"],
            | "client"
            | "readers"
            | "agentId"
            | "sessionKey"
            | "previewSeeds"
            | "pagePreviewContext"
            | "claimedReaders"
          >
        >;
      "mindcore-chat-pdf-preview": HTMLAttributes<HTMLElement>;
      "mindcore-chat-skill-learned-notice": HTMLAttributes<HTMLElement>;
      "mindcore-agent-row-chip": HTMLAttributes<HTMLElement> & {
        "prop:agentId"?: string;
      };
      "mindcore-systems-page": HTMLAttributes<HTMLElement>;
      "mindcore-systems-sidebar": HTMLAttributes<
        HTMLElementTagNameMap["mindcore-systems-sidebar"]
      > &
        ElementProperties<Pick<HTMLElementTagNameMap["mindcore-systems-sidebar"], "controller">>;
      "mindcore-mascot": LegacyAttributes<HTMLElement> & {
        mood?: MascotMood;
        "prop:size"?: number;
      };
    }
    interface SVGAttributes<T> {
      "xml:space"?: "default" | "preserve";
    }
  }
}
