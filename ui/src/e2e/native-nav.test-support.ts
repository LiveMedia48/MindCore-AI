import type { Page } from "playwright";

export async function installNativeEmbed(
  page: Page,
  host: { platform: "ios" | "macos" | "android"; formFactor: "phone" | "pad" | "desktop" },
): Promise<void> {
  await page.addInitScript((embed) => {
    Object.assign(window, { __MINDCORE_NATIVE_EMBED__: embed });
  }, host);
}

// Mirror the native app's document-start flags and document-end chrome styling.
export async function installNativeWebChrome(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const nativeWindow = window as Window & {
      __MINDCORE_NATIVE_WEB_CHROME__?: boolean;
      __MINDCORE_NATIVE_HISTORY__?: { canGoBack: boolean; canGoForward: boolean };
    };
    nativeWindow["__MINDCORE_NATIVE_WEB_CHROME__"] = true;
    nativeWindow["__MINDCORE_NATIVE_HISTORY__"] = {
      canGoBack: false,
      canGoForward: false,
    };
    const stamp = () => {
      document.documentElement.classList.add("mindcore-native-macos", "mindcore-native-web-chrome");
      document.documentElement.style.setProperty("--mindcore-native-titlebar-height", "40px");
      // The app also pads both desktop navigation surfaces past AppKit's
      // window controls (DashboardWindowController.installNativeChromeScript).
      const style = document.createElement("style");
      style.id = "mindcore-native-macos-chrome";
      style.textContent = `@media (min-width: 700px) {
        html.mindcore-native-macos .sidebar-shell,
        html.mindcore-native-macos .settings-sidebar__header {
          padding-top: max(14px, var(--mindcore-native-titlebar-height)) !important;
        }
      }`;
      (document.head ?? document.documentElement).appendChild(style);
    };
    if (document.documentElement) {
      stamp();
    } else {
      document.addEventListener("DOMContentLoaded", stamp);
    }
  });
}
