import type { JSX } from "@solidjs/web";
import { createSignal, onSettled } from "solid-js";
import { registerMindCoreIdDialogsEnglish } from "../../i18n/locales/en-mindcore-id-dialogs.ts";
import type { RecoveryKitDetails } from "../../lib/mindcore-id/kit-export.ts";
import { registerEnglishCatalog, t } from "../../lib/reactive/i18n.ts";
import { listen } from "../../lib/reactive/listener.ts";
import { clawNameFromHostname } from "./claw-name.ts";
import { OnePasswordKitSave } from "./onepassword-kit-save.tsx";

registerEnglishCatalog(registerMindCoreIdDialogsEnglish);

/** Native credential form; submitting never substitutes for the owner's save confirmation. */
export function RecoveryKitForm(props: {
  details: RecoveryKitDetails;
  accountEmail?: string | null;
  saved: boolean;
  onContinue: () => void;
  children: JSX.Element;
}) {
  let retired = false;
  // A posted task, not a timer: native submit listeners have microtask checkpoints
  // between them. Finish the whole event before the flow unmounts and scrubs fields.
  const submitTask = new MessageChannel();
  onSettled(() => {
    const stop = listen(submitTask.port1, "message", () => props.onContinue(), { once: true });
    submitTask.port1.start();
    return () => {
      retired = true;
      stop();
      submitTask.port1.close();
      submitTask.port2.close();
    };
  });
  return (
    <>
      <OnePasswordKitSave details={props.details} accountEmail={props.accountEmail} />
      <form
        id="mindcore-recovery-kit"
        name="mindcore-recovery-kit"
        aria-label={t("mindcoreId.kitTitle")}
        onSubmit={(event) => {
          event.preventDefault();
          if (retired || !props.saved) {
            return;
          }
          retired = true;
          submitTask.port2.postMessage(null);
        }}
      >
        {props.children}
      </form>
    </>
  );
}

/** The visible account fact remains a native credential field for password managers. */
export function RecoveryAccountField(props: { accountEmail?: string | null; hostname: string }) {
  let input!: HTMLInputElement;
  // Scrub detached DOM too: password managers may retain references to these fields.
  onSettled(() => () => {
    input.value = "";
    input.defaultValue = "";
  });
  return (
    <label class="oc-dialog__row">
      <span class="oc-dialog__row-label">{t("mindcoreId.kitAccount")}</span>
      <input
        ref={(element) => (input = element)}
        id="mindcore-recovery-kit-username"
        class="mindcore-id-kit__account"
        name="username"
        type="text"
        autocomplete="username"
        readonly
        value={
          props.accountEmail ||
          t("mindcoreId.kitAccountFallback", { name: clawNameFromHostname(props.hostname) })
        }
      />
    </label>
  );
}

/** The importable OCK1 code, concealed until the owner explicitly reveals it. */
export function RecoveryCodeField(props: { code: string }) {
  const [shown, setShown] = createSignal(false);
  let input!: HTMLInputElement;
  // Do not clear on submit: extension listeners must see the exact code during that event.
  onSettled(() => () => {
    input.value = "";
    input.defaultValue = "";
    input.type = "password";
  });
  return (
    <div class="field">
      <label for="mindcore-recovery-kit-password">{t("mindcoreId.kitRecoveryCode")}</label>
      <div class="row">
        <input
          ref={(element) => (input = element)}
          id="mindcore-recovery-kit-password"
          name="password"
          class="settings-input secret-reveal__code mindcore-id-kit__secret"
          type={shown() ? "text" : "password"}
          autocomplete="new-password"
          readonly
          spellcheck="false"
          value={props.code}
        />
        <button
          type="button"
          class="btn btn--sm"
          aria-controls="mindcore-recovery-kit-password"
          onClick={() => setShown((value) => !value)}
        >
          {t(shown() ? "mindcoreId.kitHideCode" : "mindcoreId.kitShowCode")}
        </button>
      </div>
      <p class="muted">{t("mindcoreId.kitPasswordManagerHint")}</p>
    </div>
  );
}
