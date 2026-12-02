import rules from "./panel-tab-strip.css?inline";

const animation = `@keyframes tabstrip-pulse {
  50% {
    opacity: 0.35;
  }
}`;

export const nativePanelTabStripCss = `:is(mindcore-terminal-panel, mindcore-browser-panel, mindcore-desktop-panel, mindcore-link-reader-panel) {
${rules}
}\n${animation}`;
