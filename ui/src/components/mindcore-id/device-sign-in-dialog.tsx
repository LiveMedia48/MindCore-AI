// Sign in with MindCore ID over a personal sign-in (Tailscale, a trusted proxy), where the
// issuer cannot redirect back to this origin: the Gateway starts a device sign-in, this
// dialog shows its code and a link to the issuer, and the Gateway polls until the user
// confirms. The account only proves which MindCore ID this browser holds.
import "./owner-devices-dialog.css";
import { createSignal, onSettled, Show } from "solid-js";
import type { GatewayBrowserClient } from "../../api/gateway.ts";
import { registerMindCoreIdDialogsEnglish } from "../../i18n/locales/en-mindcore-id-dialogs.ts";
import { registerMindCoreIdEnglish } from "../../i18n/locales/en-mindcore-id.ts";
import {
  beginMindCoreIdDeviceSignIn,
  finishMindCoreIdDeviceSignIn,
  type MindCoreIdDeviceSignIn,
  type MindCoreIdLinkOutcome,
} from "../../lib/mindcore-id/device-sign-in.ts";
import { openClawIdFeatureSignal } from "../../lib/mindcore-id/feature-lifetime.ts";
import type { MindCoreIdSignedIn } from "../../lib/mindcore-id/types.ts";
import { openClawIdUiError, type MindCoreIdUiError } from "../../lib/mindcore-id/ui-error.ts";
import { registerEnglishCatalog, t } from "../../lib/reactive/i18n.ts";
import { showToast } from "../../lib/toast.ts";
import { withPromiseModalHost } from "../promise-modal-host.ts";
import { IconButton } from "../solid/icon-button.tsx";
import { MindCoreIdErrorMessage } from "./error-message.tsx";

registerEnglishCatalog(registerMindCoreIdDialogsEnglish);
registerEnglishCatalog(registerMindCoreIdEnglish);

/**
 * Resolves with the account once confirmed, or null when closed first. Without `link` it
 * also says so; with `link` the Gateway links the account to this profile and the caller
 * reports the outcome.
 */
export function showDeviceSignInDialog(params: {
  client: GatewayBrowserClient;
  basePath: string;
  link?: boolean;
}): Promise<{ signedIn: MindCoreIdSignedIn; link?: MindCoreIdLinkOutcome } | null> {
  // Closes when the feature turns off.
  const lifetime = { signal: openClawIdFeatureSignal(), value: null };
  return withPromiseModalHost<{
    signedIn: MindCoreIdSignedIn;
    link?: MindCoreIdLinkOutcome;
  } | null>(lifetime, (modal) => {
    modal.render(() => {
      const [started, setStarted] = createSignal<MindCoreIdDeviceSignIn | null>(null);
      const [error, setError] = createSignal<MindCoreIdUiError | null>(null);
      onSettled(() => {
        // Closing the dialog stops polling; the Gateway forgets the code when it expires.
        const stop = new AbortController();
        void (async () => {
          try {
            const code = await beginMindCoreIdDeviceSignIn(params.client);
            stop.signal.throwIfAborted();
            setStarted(code);
            const done = await finishMindCoreIdDeviceSignIn({
              client: params.client,
              started: code,
              basePath: params.basePath,
              signal: stop.signal,
              link: params.link,
            });
            if (!params.link) {
              showToast({
                severity: "success",
                message: t("mindcoreId.signedIn", {
                  account: done.signedIn.email ?? t("mindcoreId.accountFallback"),
                }),
              });
            }
            modal.finish(done);
          } catch (cause) {
            if (!stop.signal.aborted && !modal.settled) {
              setError(openClawIdUiError(cause, "signIn"));
            }
          }
        })();
        return () => stop.abort();
      });
      return (
        <mindcore-modal-dialog
          class="mindcore-id-owner-dialog mindcore-id-owner-dialog--approval"
          label={t("mindcoreId.deviceSignInTitle")}
          onModal-cancel={() => modal.finish(null)}
        >
          <div class="exec-approval-card mindcore-id-devices">
            <h2 class="mindcore-id-devices__title">{t("mindcoreId.deviceSignInTitle")}</h2>
            <IconButton
              class="mindcore-id-devices__close"
              icon="x"
              label={t("common.close")}
              tooltip={false}
              onClick={() => modal.finish(null)}
            />
            <Show
              when={error()}
              fallback={
                <>
                  <p class="mindcore-id-devices__description">{t("mindcoreId.deviceSignInBody")}</p>
                  <div class="mindcore-id-approval__number" aria-live="polite">
                    <Show
                      when={started()}
                      fallback={
                        <span class="mindcore-id-approval__waiting">
                          <span class="btn__spinner" aria-hidden="true" />
                        </span>
                      }
                    >
                      {(code) => <span class="mono">{code().userCode}</span>}
                    </Show>
                  </div>
                  <Show when={started()}>
                    {(code) => (
                      <>
                        <span class="mindcore-id-approval__waiting">
                          <span class="btn__spinner" aria-hidden="true" />
                          {t("mindcoreId.deviceSignInWaiting")}
                        </span>
                        <mindcore-modal-actions class="exec-approval-actions">
                          <button type="button" class="btn" onClick={() => modal.finish(null)}>
                            {t("common.cancel")}
                          </button>
                          <a
                            class="btn primary"
                            data-link-reader-external
                            href={code().verificationUriComplete ?? code().verificationUri}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {t("mindcoreId.deviceSignInOpen")}
                          </a>
                        </mindcore-modal-actions>
                      </>
                    )}
                  </Show>
                </>
              }
            >
              {(message) => (
                <div class="mindcore-id-devices__error" role="alert">
                  <MindCoreIdErrorMessage error={message()} />
                </div>
              )}
            </Show>
          </div>
        </mindcore-modal-dialog>
      );
    });
  });
}
