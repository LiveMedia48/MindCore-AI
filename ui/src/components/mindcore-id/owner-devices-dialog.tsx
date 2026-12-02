// "Signed-in devices" from the account menu (OCF-280): the claw's active owner
// devices, who approved each one, which one is this browser, and Revoke for the
// others. Revoking also removes the devices the revoked one approved; the dialog
// names them first. Device keys are per claw, so a removal applies to this claw.
import "./owner-devices-dialog.css";
import { createMemo, createSignal, createUniqueId, For, onSettled, Show } from "solid-js";
import {
  displayFingerprint,
  fingerprint,
} from "../../../../packages/mindcore-id-protocol/src/index.ts";
import type { GatewayBrowserClient } from "../../api/gateway.ts";
import { registerMindCoreIdDialogsEnglish } from "../../i18n/locales/en-mindcore-id-dialogs.ts";
import { registerMindCoreIdEnglish } from "../../i18n/locales/en-mindcore-id.ts";
import { openClawIdFeatureSignal } from "../../lib/mindcore-id/feature-lifetime.ts";
import {
  approverOf,
  devicesApprovedBy,
  signOwnerDeviceRevocation,
  thisOwnerDevice,
} from "../../lib/mindcore-id/owner-devices.ts";
import type {
  MindCoreIdStatusResult,
  MindCoreIdOwnerDevice,
  MindCoreIdPeopleLink,
} from "../../lib/mindcore-id/types.ts";
import { openClawIdUiError, type MindCoreIdUiError } from "../../lib/mindcore-id/ui-error.ts";
import { getLocale, registerEnglishCatalog, t } from "../../lib/reactive/i18n.ts";
import { withPromiseModalHost } from "../promise-modal-host.ts";
import { IconButton } from "../solid/icon-button.tsx";
import { Icon } from "../solid/icon.tsx";
import { MindCoreIdErrorMessage } from "./error-message.tsx";
import { showOwnerApprovalDialog } from "./owner-approval-dialog.tsx";
import { createOwnerDialogMotion } from "./owner-dialog-motion.ts";

registerEnglishCatalog(registerMindCoreIdDialogsEnglish);
registerEnglishCatalog(registerMindCoreIdEnglish);

type Link = MindCoreIdPeopleLink;

// Reads the owner-only link state (devices change after every revocation).
async function readLink(client: GatewayBrowserClient): Promise<Link> {
  return (await client.request<{ link: Link }>("mindcoreId.people", {})).link;
}

// The owner key's display fingerprint, as printed on the recovery kit.
async function ownerFingerprint(link: Link): Promise<string | null> {
  try {
    // SAFETY: fingerprint rejects a malformed key, which the catch below turns into null.
    return link.rootPub ? displayFingerprint(await fingerprint(link.rootPub as never)) : null;
  } catch {
    return null;
  }
}

/** One device row with an inline, explained Revoke. */
function DeviceRow(props: {
  device: MindCoreIdOwnerDevice;
  isThisBrowser: boolean;
  approver: ReturnType<typeof approverOf>;
  approved: MindCoreIdOwnerDevice[];
  canRevoke: boolean;
  busy: boolean;
  confirming: boolean;
  morph: (element: HTMLElement) => void;
  registerElement: (element: HTMLDivElement) => () => void;
  onConfirm: (confirming: boolean) => void;
  onRevoke: () => void;
}) {
  let rowElement: HTMLDivElement | undefined;
  onSettled(() => props.registerElement(rowElement!));
  const explanation = createMemo(() => {
    const message =
      props.approved.length > 0
        ? t("mindcoreId.revokeCascade", {
            device: props.device.label,
            devices: props.approved.map((device) => device.label).join(", "),
          })
        : t("mindcoreId.revokeOne", { device: props.device.label });
    // Separate the final recovery sentence without rewriting localized copy or device names.
    const sentences = [
      ...new Intl.Segmenter(getLocale(), { granularity: "sentence" }).segment(message),
    ];
    const recoveryStart = sentences.at(-1)?.index ?? 0;
    const node = props.device.nodePeerKey
      ? [t("mindcoreId.revokeNode", { device: props.device.label })]
      : [];
    return recoveryStart
      ? [message.slice(0, recoveryStart), ...node, message.slice(recoveryStart)]
      : [message, ...node];
  });
  return (
    <div
      ref={(element) => {
        rowElement = element;
        props.morph(element);
      }}
      role="listitem"
      class={[
        "row mindcore-id-devices__row",
        { "mindcore-id-devices__row--confirming": props.confirming },
      ]}
    >
      <div class="stack mindcore-id-devices__text">
        <strong class="mindcore-id-devices__label">
          <span class="mindcore-id-devices__name" title={props.device.label}>
            {props.device.label}
          </span>
        </strong>
        <div class="muted mindcore-id-devices__hint">
          {props.device.peerKeys.length > 0
            ? t("mindcoreId.deviceRemote")
            : t("mindcoreId.deviceLocal")}
          {" · "}
          {props.approver.kind === "kit"
            ? t("mindcoreId.approvedByKit")
            : props.approver.kind === "device"
              ? t("mindcoreId.approvedByDevice", { device: props.approver.label })
              : t("mindcoreId.approvedByRemoved")}
        </div>
      </div>
      <Show when={props.device.nodePeerKey}>
        <span class="chip">{t("mindcoreId.runsTools")}</span>
      </Show>
      <Show when={props.isThisBrowser}>
        <span class="chip">{t("mindcoreId.thisBrowser")}</span>
      </Show>
      <Show when={props.canRevoke && !props.isThisBrowser}>
        <Show
          when={props.confirming}
          fallback={
            <button
              type="button"
              class="mindcore-id-devices__revoke"
              disabled={props.busy}
              onClick={() => props.onConfirm(true)}
            >
              {t("mindcoreId.revoke")}
            </button>
          }
        >
          <div class="mindcore-id-devices__confirmation mindcore-id-owner-enter">
            <div role="note">
              <For each={explanation()}>{(sentence) => <p>{sentence}</p>}</For>
            </div>
            <mindcore-modal-actions>
              <button
                type="button"
                class="btn btn--sm"
                disabled={props.busy}
                onClick={() => props.onConfirm(false)}
              >
                {t("common.cancel")}
              </button>
              <button
                type="button"
                class="btn btn--sm danger mindcore-id-devices__confirm-revoke"
                disabled={props.busy}
                onClick={() => props.onRevoke()}
              >
                {t("mindcoreId.revokeConfirm", { device: props.device.label })}
              </button>
            </mindcore-modal-actions>
          </div>
        </Show>
      </Show>
    </div>
  );
}

/**
 * Shows the claw's owner devices. Only an owner device (a browser holding its
 * key) can revoke; this browser can't revoke itself. Resolves when closed.
 */
export function showOwnerDevicesDialog(params: { client: GatewayBrowserClient }): Promise<void> {
  // Closes when the feature turns off.
  const lifetime = { signal: openClawIdFeatureSignal(), value: undefined };
  return withPromiseModalHost<void>(lifetime, (modal) => {
    modal.render(() => {
      const [link, setLink] = createSignal<Link | null>(null);
      const [ownPub, setOwnPub] = createSignal<string | null>(null);
      const [ownerFp, setOwnerFp] = createSignal<string | null>(null);
      const [localOperator, setLocalOperator] = createSignal(false);
      const [remoteOwner, setRemoteOwner] = createSignal(false);
      const [busy, setBusy] = createSignal(false);
      const [confirming, setConfirming] = createSignal<string | null>(null);
      const [securityOpen, setSecurityOpen] = createSignal(false);
      const securityId = createUniqueId();
      const [error, setError] = createSignal<MindCoreIdUiError | null>(null);
      const motion = createOwnerDialogMotion();
      const rowElements = new Map<string, HTMLDivElement>();
      let revocationPending = false;
      const refresh = async () => {
        try {
          const [next, status] = await Promise.all([
            readLink(params.client),
            params.client.request<MindCoreIdStatusResult>("mindcoreId.status", {}),
          ]);
          setLocalOperator(status.channel === "local_operator" && next.linked);
          setRemoteOwner(status.channel === "tunnel" && status.owner === true && next.linked);
          setOwnPub((await thisOwnerDevice(next).catch(() => undefined))?.devicePub ?? null);
          setOwnerFp(await ownerFingerprint(next));
          // Only a fresh Gateway listing can start removal, including cascade removals.
          if (revocationPending && !modal.settled) {
            const remaining = new Set(next.ownerDevices?.map((device) => device.devicePub));
            await motion.collapse(
              [...rowElements].filter(([key]) => !remaining.has(key)).map(([, row]) => row),
            );
          }
          setLink(next);
          if (!next.ownerDevices?.some((device) => device.devicePub === confirming())) {
            setConfirming(null);
          }
        } catch (failure) {
          setError(openClawIdUiError(failure, "devices"));
        }
      };
      const revoke = async (device: MindCoreIdOwnerDevice) => {
        const current = link();
        if (!current || revocationPending) {
          return;
        }
        revocationPending = true;
        setBusy(true);
        setError(null);
        try {
          const statement = await signOwnerDeviceRevocation(current, device);
          await params.client.request("mindcoreId.authority", { action: "submit", statement });
        } catch (failure) {
          setError(openClawIdUiError(failure, "remove"));
        } finally {
          await refresh();
          revocationPending = false;
          setBusy(false);
        }
      };
      onSettled(() => {
        void refresh();
      });
      const devices = createMemo(() => {
        const current = ownPub();
        return (link()?.ownerDevices ?? []).toSorted(
          (a, b) => Number(b.devicePub === current) - Number(a.devicePub === current),
        );
      });
      return (
        <mindcore-modal-dialog
          class="mindcore-id-owner-dialog mindcore-id-owner-dialog--devices"
          label={t("mindcoreId.yourDevices")}
          description={t("mindcoreId.yourDevicesBody")}
          onModal-cancel={() => modal.finish(undefined)}
        >
          <div ref={motion.card} class="exec-approval-card mindcore-id-devices">
            <h2 class="exec-approval-title mindcore-id-devices__title">
              {t("mindcoreId.yourDevices")}
            </h2>
            <IconButton
              class="mindcore-id-devices__close"
              icon="x"
              label={t("common.close")}
              tooltip={false}
              onClick={() => modal.finish(undefined)}
            />
            <p class="mindcore-id-devices__description">{t("mindcoreId.yourDevicesBody")}</p>
            <Show when={error()}>
              {(message) => (
                <div class="mindcore-id-devices__error mindcore-id-owner-enter" role="alert">
                  <MindCoreIdErrorMessage error={message()} />
                </div>
              )}
            </Show>
            <div
              class={[
                "list mindcore-id-devices__list",
                { "mindcore-id-owner-enter": devices().length > 0 },
              ]}
              role="list"
              tabindex={0}
              aria-label={t("mindcoreId.yourDevices")}
            >
              <For each={devices()} keyed={(device) => device.devicePub}>
                {(device) => (
                  <DeviceRow
                    device={device()}
                    isThisBrowser={device().devicePub === ownPub()}
                    approver={approverOf(devices(), device())}
                    approved={
                      confirming() === device().devicePub
                        ? devicesApprovedBy(devices(), device())
                        : []
                    }
                    canRevoke={Boolean(ownPub())}
                    busy={busy()}
                    confirming={confirming() === device().devicePub}
                    morph={motion.section}
                    registerElement={(element) => {
                      // The keyed row owns this registration until it unmounts.
                      const initialDevicePub = device().devicePub;
                      rowElements.set(initialDevicePub, element);
                      return () => {
                        rowElements.delete(initialDevicePub);
                      };
                    }}
                    onConfirm={(value) => setConfirming(value ? device().devicePub : null)}
                    onRevoke={() => void revoke(device())}
                  />
                )}
              </For>
            </div>
            <div
              ref={motion.section}
              id={securityId}
              class={["mindcore-id-devices__kit", { "mindcore-id-owner-enter": securityOpen() }]}
              hidden={!securityOpen()}
            >
              <Show when={ownerFp()}>
                {(fp) => (
                  <>
                    <dl>
                      <dt>{t("mindcoreId.kitOwnerFingerprint")}</dt>
                      <dd>{fp()}</dd>
                    </dl>
                    <p>{t("mindcoreId.recoveryKitLine")}</p>
                  </>
                )}
              </Show>
            </div>
            <div class="mindcore-id-devices__footer mindcore-id-owner-enter">
              <Show when={ownerFp()}>
                <button
                  type="button"
                  class="mindcore-id-devices__security"
                  aria-expanded={securityOpen() ? "true" : "false"}
                  aria-controls={securityId}
                  onClick={() => setSecurityOpen((open) => !open)}
                >
                  {t("mindcoreId.securityDetails")}
                  <Icon name="chevronDown" />
                </button>
              </Show>
              <Show when={remoteOwner()}>
                <mindcore-modal-actions>
                  <a class="btn primary" href="/_loader/?stay=1&view=approve">
                    {t("mindcoreId.approveNewDevice")}
                  </a>
                </mindcore-modal-actions>
              </Show>
              <Show when={localOperator() && ownPub()}>
                <mindcore-modal-actions>
                  <button
                    type="button"
                    class="btn primary"
                    onClick={() => {
                      modal.finish(undefined);
                      void showOwnerApprovalDialog({
                        client: params.client,
                        onDevices: () => void showOwnerDevicesDialog(params),
                      });
                    }}
                  >
                    {t("mindcoreId.approveNewDevice")}
                  </button>
                </mindcore-modal-actions>
              </Show>
            </div>
          </div>
        </mindcore-modal-dialog>
      );
    });
  });
}
