import "../../styles/secret-reveal.css";
import "./make-reachable-dialog.css";
import {
  createMemo,
  createSignal,
  Errored,
  For,
  Loading,
  Match,
  onSettled,
  Show,
  Switch,
} from "solid-js";
import type { GatewayBrowserClient } from "../../api/gateway.ts";
import { registerMindCoreIdDialogsEnglish } from "../../i18n/locales/en-mindcore-id-dialogs.ts";
import { registerMindCoreIdEnglish } from "../../i18n/locales/en-mindcore-id.ts";
import { requestMindCoreIdLinkCode } from "../../lib/mindcore-id/account.ts";
import {
  announceOwnerDeviceKey,
  ensureOwnerDeviceSigner,
} from "../../lib/mindcore-id/device-key.ts";
import { openClawIdFeatureSignal } from "../../lib/mindcore-id/feature-lifetime.ts";
import type { RecoveryKitDetails } from "../../lib/mindcore-id/kit-export.ts";
import {
  LINK_STEPS,
  runLinkSteps,
  watchRelay,
  type LinkStep,
  type LinkStepState,
} from "../../lib/mindcore-id/link-steps.ts";
import { createMindCoreIdCeremony, linkCodePageUrl } from "../../lib/mindcore-id/link.ts";
import type {
  MindCoreIdLinkPreparation,
  MindCoreIdPublication,
  MindCoreIdSignedIn,
  MindCoreIdStatusResult,
} from "../../lib/mindcore-id/types.ts";
import { openClawIdUiError, type MindCoreIdUiError } from "../../lib/mindcore-id/ui-error.ts";
import { registerEnglishCatalog, t } from "../../lib/reactive/i18n.ts";
import { showConfirmDialog } from "../confirm-dialog.ts";
import { handleCopyButton } from "../copy-button-state.ts";
import { withPromiseModalHost } from "../promise-modal-host.ts";
import { DialogHeader } from "../solid/dialog-header.tsx";
import { Icon } from "../solid/icon.tsx";
import { Tooltip } from "../solid/tooltip.tsx";
import { clawNameFromHostname } from "./claw-name.ts";
import { MindCoreIdErrorMessage } from "./error-message.tsx";
import { RecoveryKitForm } from "./recovery-kit-form.tsx";
import { RecoveryKitPanel } from "./recovery-kit-panel.tsx";
import { createSetupMotion } from "./setup-motion.ts";
import { profileNotice, SetupProfileNotice, type ProfileNotice } from "./setup-profile-notice.tsx";

function StepTooltip(props: { error: MindCoreIdUiError; failed: boolean }) {
  return (
    <Tooltip class="mindcore-id-steps__tooltip" placement="top-end" openOnClick>
      <button
        type="button"
        class="mindcore-id-steps__info"
        aria-label={props.failed ? t("mindcoreId.technicalDetails") : props.error.message}
      >
        <Icon name={props.failed ? "circleAlert" : "info"} />
      </button>
      <span slot="content" class="mindcore-id-steps__tip">
        <Show when={!props.failed}>
          <span>{props.error.message}</span>
        </Show>
        <Show when={props.error.detail}>
          <code tabindex={props.error.detail.length > 160 ? 0 : undefined}>
            {props.error.detail}
          </code>
        </Show>
      </span>
    </Tooltip>
  );
}

registerEnglishCatalog(registerMindCoreIdDialogsEnglish);
registerEnglishCatalog(registerMindCoreIdEnglish);

type Step =
  | { kind: "name" }
  | { kind: "kit"; preparation: MindCoreIdLinkPreparation; details: RecoveryKitDetails }
  | { kind: "linking"; hostname: string }
  | { kind: "done"; hostname: string; publication: MindCoreIdPublication | null }
  | { kind: "failed"; hostname: string; message: MindCoreIdUiError };

// The step when it is of `kind`, otherwise false (for <Match when>).
function stepOfKind<K extends Step["kind"]>(
  step: Step,
  kind: K,
): Extract<Step, { kind: K }> | false {
  if (step.kind !== kind) {
    return false;
  }
  // SAFETY: the discriminant was just compared with kind.
  return step as Extract<Step, { kind: K }>;
}

// Whether the claw's outbound relay connection is up (mindcoreId.status tunnel).
async function readRelayOnline(client: GatewayBrowserClient): Promise<boolean> {
  const result = await client.request<MindCoreIdStatusResult>("mindcoreId.status", {});
  const tunnel = result.status.tunnel;
  return result.status.state === "on" && tunnel?.state === "running" && tunnel.relayOnline === true;
}

// Publication codes distinguish temporary outages from setup and security refusals.
function publicationError(publication: MindCoreIdPublication | null): MindCoreIdUiError {
  if (publication?.state === "failed") {
    const mapped = openClawIdUiError(publication, "setup");
    if (publication.retryable === true) {
      return { ...mapped, message: `${mapped.message} ${t("mindcoreId.setupRetrying")}` };
    }
    return ["unavailable", "registration_unavailable"].includes(publication.code)
      ? { ...mapped, message: t("mindcoreId.publicationStopped") }
      : mapped;
  }
  return {
    message: t(
      publication?.state === "needs_enrollment_code"
        ? "mindcoreId.doneNeedsLinkCode"
        : "mindcoreId.publicationPending",
    ),
    detail: "",
  };
}

/** The address Discovery offers for a claw name (mindcoreId.authority check_name). */
type NameCheck = { name: string; accountTag: string; hostname: string; available: boolean };

/** Emphasize the address without changing the catalog's surrounding copy. */
function AddressMessage(props: { message: string; hostname: string }) {
  const address = () => `https://${props.hostname}`;
  return (
    <For each={props.message.split(address())}>
      {(part, index) => (
        <>
          <Show when={index() > 0}>
            <strong class="mindcore-id-setup__address">{address()}</strong>
          </Show>
          {part}
        </>
      )}
    </For>
  );
}

// The name offered until the owner types one.
const DEFAULT_CLAW_NAME = "claw";

/**
 * "Make reachable" (spec section 4; onboarding mockup steps 5-8): the owner
 * names the claw (Discovery assigns "<name>-<account tag>.<loader domain>" for
 * the link code's account); gets the recovery kit
 * and Continue unlocks only after a save action or the confirmation; then four
 * linking steps run in view: signing with the owner key, pinning it on the
 * claw, registration (possession proof and address reservation) and the relay
 * connection. Only signed statements reach the Gateway. Resolves true once linked.
 * When the Control UI is signed in to MindCore ID, the link code comes from the
 * account; otherwise (or if that fails) the owner pastes one. With `linkProfile` (an admin
 * on a personal sign-in), the commit also links that account to the admin's profile; if the
 * Gateway does not, a note under the steps says so, offers Link your profile when a fresh
 * sign-in can fix it, and the claw stays linked. The relay step keeps checking the claw's
 * relay connection while the dialog stays open.
 */
export function showMakeReachableDialog(params: {
  client: GatewayBrowserClient;
  loaderDomain: string;
  signedIn?: MindCoreIdSignedIn | null;
  linkProfile?: boolean;
}): Promise<boolean> {
  const ceremony = createMindCoreIdCeremony();
  // Closes when the feature turns off; the kit's secrets are dropped however it closes.
  const lifetime = { signal: openClawIdFeatureSignal(), value: false };
  return withPromiseModalHost<boolean>(lifetime, (modal) => {
    modal.render(() => {
      let copyLinkLabel!: HTMLSpanElement;
      const motion = createSetupMotion();
      onSettled(motion.observe);
      const [step, setStep] = createSignal<Step>({ kind: "name" });
      const [saved, setSaved] = createSignal(false);
      const [preparing, setPreparing] = createSignal(false);
      const [enrollmentCode, setEnrollmentCode] = createSignal("");
      const [name, setName] = createSignal(DEFAULT_CLAW_NAME);
      const [check, setCheck] = createSignal<NameCheck | null>(null);
      const [nameError, setNameError] = createSignal<MindCoreIdUiError | null>(null);
      const [codeFromAccount, setCodeFromAccount] = createSignal(Boolean(params.signedIn));
      const [codeError, setCodeError] = createSignal<MindCoreIdUiError | null>(null);
      const [closeAttempt, setCloseAttempt] = createSignal<{ result: Promise<boolean> }>();
      const [profile, setProfile] = createSignal<ProfileNotice | null>(null);
      const closeResult = createMemo(() => closeAttempt()?.result.then(() => null) ?? null);
      const nameRequest = () => ({
        enrollmentCode: enrollmentCode().trim(),
        name: name().trim().toLowerCase(),
      });
      // Asks the Gateway (and through it Discovery) whether the name is free.
      const checkName = async (code = enrollmentCode()) => {
        setCheck(null);
        setNameError(null);
        if (!code.trim() || !nameRequest().name) {
          return;
        }
        try {
          setCheck(
            await params.client.request<NameCheck>("mindcoreId.authority", {
              action: "check_name",
              ...nameRequest(),
              enrollmentCode: code.trim(),
            }),
          );
        } catch (error) {
          setNameError(openClawIdUiError(error, "setup"));
        }
      };
      // Fills the link code from the signed-in account, then checks the default name.
      const fillCodeFromAccount = async (signedIn: MindCoreIdSignedIn) => {
        try {
          const code = await requestMindCoreIdLinkCode(params.client, signedIn);
          setEnrollmentCode(code);
          // Solid writes settle later; check the acquired code, not the stale signal.
          await checkName(code);
        } catch (error) {
          setCodeFromAccount(false);
          setCodeError(openClawIdUiError(error, "linkCode"));
        }
      };
      // The account is fixed for this dialog; prefill once it has rendered.
      const signedIn = params.signedIn;
      onSettled(() => {
        if (signedIn) {
          void fillCodeFromAccount(signedIn);
        }
      });
      // Records the address the owner root will sign; Discovery assigns it at registration.
      // One preparation runs at a time, and only the name step accepts its answer, so a
      // late answer never returns the dialog to a step that would make another kit.
      // A plain flag, so a second click in the same tick sees the first one.
      let prepareRunning = false;
      const prepare = async () => {
        if (prepareRunning || modal.settled) {
          return;
        }
        prepareRunning = true;
        setPreparing(true);
        setNameError(null);
        try {
          const preparation = await params.client.request<MindCoreIdLinkPreparation>(
            "mindcoreId.authority",
            { action: "prepare", ...nameRequest() },
          );
          if (modal.settled) {
            return;
          }
          const kit = await ceremony.createKit();
          if (modal.settled) {
            ceremony.discard();
            return;
          }
          const owner = params.signedIn?.email ?? params.signedIn?.name ?? null;
          setSaved(false);
          setStep({
            kind: "kit",
            preparation,
            details: { kit, hostname: preparation.hostname, owner, createdAt: new Date() },
          });
        } catch (error) {
          setNameError(openClawIdUiError(error, "setup"));
        } finally {
          prepareRunning = false;
          setPreparing(false);
        }
      };
      const finish = (linked: boolean) => {
        ceremony.discard();
        modal.finish(linked);
      };
      const [linkStates, setLinkStates] = createSignal<Record<LinkStep, LinkStepState>>(
        // SAFETY: fromEntries over every LINK_STEPS id builds a complete record.
        Object.fromEntries(LINK_STEPS.map((id) => [id, { state: "waiting" }])) as Record<
          LinkStep,
          LinkStepState
        >,
      );
      const reportStep = (id: LinkStep, state: LinkStepState) =>
        setLinkStates((current) => ({ ...current, [id]: state }));
      // The four honest linking steps (lib/mindcore-id/link-steps.ts).
      const link = async (preparation: MindCoreIdLinkPreparation) => {
        if (modal.settled) {
          return;
        }
        setStep({ kind: "linking", hostname: preparation.hostname });
        let signed: Awaited<ReturnType<typeof ceremony.sign>> | undefined;
        let profileLink: string | null = null;
        try {
          const publication = await runLinkSteps(
            {
              sign: async () => {
                // Stored before commit, so a lost answer cannot lose the admitted key.
                const device = await ensureOwnerDeviceSigner(preparation.claw_id);
                lifetime.signal?.throwIfAborted();
                signed = await ceremony.sign(preparation, device, t("mindcoreId.thisBrowser"));
                // The owner key is no longer needed once the statements are signed.
                ceremony.discard();
              },
              commit: async () => {
                lifetime.signal?.throwIfAborted();
                const idToken = params.linkProfile ? params.signedIn?.idToken : undefined;
                const result = await params.client.request<{
                  publication: MindCoreIdPublication | null;
                  profileLink?: string | null;
                }>("mindcoreId.authority", {
                  action: "commit",
                  ...signed,
                  enrollmentCode: nameRequest().enrollmentCode,
                  ...(idToken ? { idToken } : {}),
                });
                announceOwnerDeviceKey();
                profileLink = result.profileLink ?? null;
                return result.publication;
              },
            },
            { notPublished: (outcome) => publicationError(outcome).message },
            reportStep,
          );
          if (params.linkProfile) {
            setProfile(profileNotice(profileLink));
          }
          setStep({ kind: "done", hostname: preparation.hostname, publication });
          void watchRelay(
            {
              relayOnline: () => readRelayOnline(params.client),
              sleep: (ms) =>
                new Promise((resolve) => {
                  setTimeout(resolve, ms);
                }),
              active: () => !modal.settled && !lifetime.signal?.aborted,
              now: () => Date.now(),
            },
            t("mindcoreId.stepRelayOffline"),
            reportStep,
          );
        } catch (error) {
          ceremony.discard();
          setStep({
            kind: "failed",
            hostname: preparation.hostname,
            message: openClawIdUiError(error, "setup"),
          });
        }
      };
      const progress = () => {
        const current = step();
        return current.kind === "linking" || current.kind === "done" || current.kind === "failed"
          ? current
          : false;
      };
      const stepError = (id: LinkStep): MindCoreIdUiError | null => {
        const current = step();
        const state = linkStates()[id];
        if (
          current.kind === "done" &&
          id === "reserve" &&
          current.publication?.state !== "published"
        ) {
          return publicationError(current.publication);
        }
        if (current.kind === "failed" && state.state === "failed") {
          return current.message;
        }
        return "message" in state ? { message: state.message, detail: "" } : null;
      };
      const needsAttention = () =>
        profile() !== null ||
        LINK_STEPS.some((id) => ["warning", "failed"].includes(linkStates()[id].state));
      const requestClose = async () => {
        if (step().kind === "linking" || modal.settled) {
          return;
        }
        // Every user exit confirms before dropping the once-shown kit.
        if (step().kind === "kit") {
          const result = showConfirmDialog({
            title: t("common.cancel"),
            message: t("mindcoreId.kitBody"),
            confirmLabel: t("common.cancel"),
            cancelLabel: t("common.back"),
            signal: lifetime.signal,
          });
          setCloseAttempt({ result });
          try {
            if (!(await result)) {
              return;
            }
          } catch {
            // The retained outcome slot shows the error without discarding the kit.
            return;
          }
        }
        if (!modal.settled) {
          finish(step().kind === "done");
        }
      };
      const cancel = (event: Event) => {
        event.preventDefault();
        void requestClose();
      };
      return (
        <mindcore-modal-dialog
          class="mindcore-id-setup-dialog"
          label={t("mindcoreId.dialogTitle")}
          description={t("mindcoreId.dialogDescription")}
          onModal-cancel={cancel}
        >
          <div
            class="oc-dialog mindcore-id-setup"
            data-noclose={step().kind === "kit" || step().kind === "linking" ? "" : undefined}
          >
            <DialogHeader
              title={t("mindcoreId.dialogTitle")}
              description={
                step().kind === "name" && codeFromAccount()
                  ? t("mindcoreId.signedInLinkCode", {
                      account: signedIn?.email ?? t("mindcoreId.accountFallback"),
                    })
                  : undefined
              }
              onClose={() => void requestClose()}
              closeDisabled={step().kind === "kit" || step().kind === "linking"}
            />
            <div
              class="oc-dialog__body"
              ref={motion.body}
              data-step={
                progress()
                  ? "progress"
                  : step().kind === "name" && !codeFromAccount()
                    ? "manual"
                    : step().kind
              }
            >
              <Switch>
                <Match when={step().kind === "name"}>
                  <Show when={!codeFromAccount()}>
                    <div class="mindcore-id-setup__field">
                      <label for="mindcore-id-link-code">{t("mindcoreId.enrollmentCode")}</label>
                      <div class="mindcore-id-setup__inline">
                        <input
                          id="mindcore-id-link-code"
                          class="settings-input"
                          type="text"
                          autocomplete="off"
                          spellcheck="false"
                          disabled={preparing()}
                          value={enrollmentCode()}
                          aria-describedby="mindcore-id-code-status"
                          onInput={(event) => {
                            setEnrollmentCode(event.currentTarget.value);
                            setCheck(null);
                          }}
                          onChange={() => void checkName()}
                        />
                        <a
                          class="btn"
                          href={linkCodePageUrl(params.loaderDomain)}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {t("mindcoreId.getLinkCode")}
                        </a>
                      </div>
                      <div
                        id="mindcore-id-code-status"
                        ref={motion.slot}
                        class={["mindcore-id-setup__status", { "is-error": Boolean(codeError()) }]}
                        role="status"
                      >
                        <Show when={codeError()} fallback={t("mindcoreId.enrollmentCodeHint")}>
                          {(error) => <MindCoreIdErrorMessage error={error()} />}
                        </Show>
                      </div>
                    </div>
                  </Show>
                  <div class="mindcore-id-setup__field">
                    <label for="mindcore-id-claw-name">{t("mindcoreId.clawName")}</label>
                    <input
                      id="mindcore-id-claw-name"
                      class="settings-input"
                      type="text"
                      autocomplete="off"
                      spellcheck="false"
                      maxlength={57}
                      disabled={preparing()}
                      value={name()}
                      aria-describedby="mindcore-id-name-status"
                      aria-invalid={nameError() || check()?.available === false ? "true" : "false"}
                      onInput={(event) => {
                        setName(event.currentTarget.value);
                        setCheck(null);
                        setNameError(null);
                      }}
                      onChange={() => void checkName()}
                    />
                    <div
                      id="mindcore-id-name-status"
                      ref={motion.slot}
                      class={[
                        "mindcore-id-setup__status",
                        { "is-error": Boolean(nameError()) || check()?.available === false },
                      ]}
                      role="status"
                    >
                      <Show
                        when={nameError()}
                        fallback={
                          <Show when={check()} fallback={t("mindcoreId.clawNameHint")}>
                            {(checked) => (
                              <span>
                                <Show
                                  when={checked().available}
                                  fallback={t("mindcoreId.nameTaken", { host: checked().hostname })}
                                >
                                  <AddressMessage
                                    message={t("mindcoreId.nameAvailable", {
                                      host: checked().hostname,
                                    })}
                                    hostname={checked().hostname}
                                  />
                                </Show>
                              </span>
                            )}
                          </Show>
                        }
                      >
                        {(error) => <MindCoreIdErrorMessage error={error()} />}
                      </Show>
                    </div>
                  </div>
                  <mindcore-modal-actions>
                    <button type="button" class="btn" onClick={() => void requestClose()}>
                      {t("common.cancel")}
                    </button>
                    <button
                      type="button"
                      class="btn primary"
                      disabled={
                        preparing() ||
                        !nameRequest().enrollmentCode ||
                        !nameRequest().name ||
                        check()?.available === false
                      }
                      onClick={() => void prepare()}
                    >
                      <Show when={preparing()}>
                        <Icon name="loaderCircle" class="mindcore-id-setup__spinner" />
                      </Show>
                      {t("mindcoreId.continue")}
                    </button>
                  </mindcore-modal-actions>
                </Match>
                <Match when={stepOfKind(step(), "kit")}>
                  {(kitStep) => (
                    <>
                      <div class="mindcore-id-kit__lead">
                        <p>
                          <strong>{t("mindcoreId.kitTitle")}</strong>
                        </p>
                        <p>{t("mindcoreId.kitBody")}</p>
                      </div>
                      <RecoveryKitForm
                        details={kitStep().details}
                        accountEmail={params.signedIn?.email}
                        saved={saved()}
                        onContinue={() => void link(kitStep().preparation)}
                      >
                        <RecoveryKitPanel
                          details={kitStep().details}
                          accountEmail={params.signedIn?.email}
                          saved={saved()}
                          onSaved={setSaved}
                          statusRef={motion.slot}
                        />
                        <Loading on={closeAttempt()}>
                          <Errored
                            fallback={(error) => (
                              <div class="callout danger" role="alert">
                                <MindCoreIdErrorMessage
                                  error={openClawIdUiError(error(), "setup")}
                                />
                              </div>
                            )}
                          >
                            {closeResult()}
                          </Errored>
                        </Loading>
                        <mindcore-modal-actions>
                          <button type="button" class="btn" onClick={() => void requestClose()}>
                            {t("common.cancel")}
                          </button>
                          <button type="submit" class="btn primary" disabled={!saved()}>
                            {t("mindcoreId.continue")}
                          </button>
                        </mindcore-modal-actions>
                      </RecoveryKitForm>
                    </>
                  )}
                </Match>
                <Match when={progress()}>
                  {(current) => (
                    <>
                      <div role="status" aria-live="polite">
                        <p
                          class={[
                            "mindcore-id-linking__title",
                            { "is-error": current().kind === "failed" },
                          ]}
                        >
                          <Show
                            when={stepOfKind(current(), "failed")}
                            fallback={
                              <Show
                                when={current().kind === "done"}
                                fallback={t("mindcoreId.linkingTitle", {
                                  name: clawNameFromHostname(current().hostname),
                                })}
                              >
                                <AddressMessage
                                  message={t("mindcoreId.doneBody", { host: current().hostname })}
                                  hostname={current().hostname}
                                />
                              </Show>
                            }
                          >
                            {(failed) => failed().message.message}
                          </Show>
                        </p>
                        <ol class="mindcore-id-steps">
                          <For each={LINK_STEPS}>
                            {(id) => {
                              const state = () => linkStates()[id].state;
                              const error = createMemo(() => stepError(id));
                              const tooltip = () => {
                                const value = error();
                                return value && (state() === "warning" || value.detail)
                                  ? value
                                  : null;
                              };
                              return (
                                <li class="mindcore-id-steps__item" data-state={state()}>
                                  <span class="mindcore-id-steps__label">
                                    {t(`mindcoreId.step_${id}`, {
                                      name: clawNameFromHostname(current().hostname),
                                      host: current().hostname,
                                    })}
                                  </span>
                                  <span class="mindcore-id-steps__mark" ref={motion.mark}>
                                    <Show
                                      when={tooltip()}
                                      fallback={
                                        <Icon
                                          name={
                                            state() === "done"
                                              ? "check"
                                              : state() === "running"
                                                ? "loaderCircle"
                                                : state() === "waiting"
                                                  ? "circleDashed"
                                                  : state() === "failed"
                                                    ? "circleAlert"
                                                    : "info"
                                          }
                                          class={
                                            state() === "running"
                                              ? "mindcore-id-setup__spinner"
                                              : undefined
                                          }
                                        />
                                      }
                                    >
                                      {(value) => (
                                        <StepTooltip
                                          error={value()}
                                          failed={state() === "failed"}
                                        />
                                      )}
                                    </Show>
                                  </span>
                                </li>
                              );
                            }}
                          </For>
                        </ol>
                      </div>
                      <Show when={current().kind === "done" && profile()}>
                        {(notice) => (
                          <SetupProfileNotice
                            notice={notice()}
                            client={params.client}
                            active={() => !modal.settled}
                            onChange={setProfile}
                          />
                        )}
                      </Show>
                      <mindcore-modal-actions>
                        <Show when={stepOfKind(step(), "done")}>
                          {(done) => (
                            <Show when={done().publication?.state === "published"}>
                              <button
                                type="button"
                                class="btn"
                                onClick={(event) =>
                                  void handleCopyButton(
                                    event,
                                    `https://${done().hostname}`,
                                    t("mindcoreId.copyRemoteLink"),
                                    { label: copyLinkLabel },
                                  )
                                }
                              >
                                <Icon name="link" />
                                <span ref={(element) => (copyLinkLabel = element)}>
                                  {t("mindcoreId.copyRemoteLink")}
                                </span>
                              </button>
                            </Show>
                          )}
                        </Show>
                        <button
                          type="button"
                          class={["btn", { primary: !needsAttention() }]}
                          disabled={current().kind === "linking"}
                          onClick={() => void requestClose()}
                        >
                          {t(needsAttention() ? "common.close" : "mindcoreId.done")}
                        </button>
                      </mindcore-modal-actions>
                    </>
                  )}
                </Match>
              </Switch>
            </div>
          </div>
        </mindcore-modal-dialog>
      );
    });
  }).finally(() => ceremony.discard());
}
