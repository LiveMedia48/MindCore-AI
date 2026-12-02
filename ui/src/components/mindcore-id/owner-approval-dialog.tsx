// SAS confirmation from the original local browser. The domain owner keeps signatures and ordering.
import "./owner-devices-dialog.css";
import { createMemo, createSignal, For, Show } from "solid-js";
import type { GatewayBrowserClient } from "../../api/gateway.ts";
import { pathForRoute } from "../../app-route-paths.ts";
import { resolveControlUiPaths } from "../../app/browser.ts";
import { registerMindCoreIdDialogsEnglish } from "../../i18n/locales/en-mindcore-id-dialogs.ts";
import { registerMindCoreIdEnglish } from "../../i18n/locales/en-mindcore-id.ts";
import { shouldHandleNavigationClick } from "../../lib/navigation-click.ts";
import { openClawIdFeatureSignal } from "../../lib/mindcore-id/feature-lifetime.ts";
import { ownerApprovalFor } from "../../lib/mindcore-id/owner-approval-lifetime.ts";
import type { OwnerApproval, OwnerApprovalRequest } from "../../lib/mindcore-id/owner-approval.ts";
import { openClawIdUiError } from "../../lib/mindcore-id/ui-error.ts";
import { registerEnglishCatalog, t } from "../../lib/reactive/i18n.ts";
import { projectOwner } from "../../lib/reactive/projection.ts";
import { withPromiseModalHost } from "../promise-modal-host.ts";
import { IconButton } from "../solid/icon-button.tsx";
import { clawNameFromHostname } from "./claw-name.ts";
import { MindCoreIdErrorMessage } from "./error-message.tsx";
import { createOwnerDialogMotion } from "./owner-dialog-motion.ts";

registerEnglishCatalog(registerMindCoreIdDialogsEnglish);
registerEnglishCatalog(registerMindCoreIdEnglish);

// Each request owns its optional expiry input, not the cryptographic attempt state.
function ApprovalRow(props: {
  request: OwnerApprovalRequest;
  claw: string;
  owner: OwnerApproval;
  onDevices: () => void;
  onClose: () => void;
}) {
  const [days, setDays] = createSignal("");
  const [comparedCode, setComparedCode] = createSignal("");
  const expiry = () => (days().trim() ? Number(days()) : null);
  const valid = () =>
    expiry() === null || (Number.isSafeInteger(expiry()) && expiry()! > 0 && expiry()! <= 3650);
  const inactive = () => props.request.expired || props.request.uncertain;
  const error = createMemo(() =>
    props.request.error ? openClawIdUiError(props.request.error, "approval") : null,
  );
  return (
    <section class="mindcore-id-approval__request">
      <strong class="mindcore-id-approval__browser mindcore-id-owner-enter">
        {props.request.label}
      </strong>
      <Show when={props.request.member}>
        {(member) => (
          <p class="mindcore-id-devices__description">
            {t("mindcoreId.approvalMemberClaim", { member: member().name })}
            <br />
            {t("mindcoreId.approvalMemberRequest")}
            <Show when={member().email && member().email !== member().name}>
              <br />
              {member().email}
            </Show>
            <Show when={member().location}>
              <br />
              {t("mindcoreId.approvalReportedLocation", { location: member().location! })}
            </Show>
          </p>
        )}
      </Show>
      <Show when={!props.request.error && !props.request.expired}>
        <p class="mindcore-id-devices__description mindcore-id-owner-enter">
          {props.request.member
            ? t("mindcoreId.approvalMemberCompare", { member: props.request.member.name })
            : t("mindcoreId.approvalCompare")}
        </p>
      </Show>
      <Show when={!props.request.error && !props.request.expired && props.request.tools}>
        {(tools) => (
          <p class="mindcore-id-devices__description mindcore-id-owner-enter">
            {t("mindcoreId.approvalRunsTools", {
              device: props.request.label,
              claw: props.claw,
              surface:
                [...new Set([...tools().caps, ...tools().commands])].join(", ") ||
                t("mindcoreId.approvalNoTools"),
            })}
          </p>
        )}
      </Show>
      <Show when={error()}>
        {(message) => (
          <div class="mindcore-id-devices__error mindcore-id-owner-enter" role="alert">
            {props.request.uncertain && props.request.member
              ? t("mindcoreId.approvalMemberUncertain", { member: props.request.member.name })
              : message().message}
          </div>
        )}
      </Show>
      <Show when={!props.request.member && (props.request.code || !inactive())}>
        <div
          class={[
            "mindcore-id-approval__number",
            { "mindcore-id-approval__number--inactive": inactive() },
          ]}
          aria-live="polite"
        >
          <Show
            when={props.request.code}
            fallback={
              <span class="mindcore-id-approval__waiting mindcore-id-owner-enter">
                <span class="btn__spinner" aria-hidden="true" />
                {t("mindcoreId.approvalWaiting")}
              </span>
            }
          >
            {(code) => (
              <span class="mindcore-id-owner-enter">
                {code().replace(/^(\d{3})(\d{3})$/, "$1 $2")}
              </span>
            )}
          </Show>
        </div>
      </Show>
      <Show when={error()?.detail}>
        {(detail) => (
          <details class="mindcore-id-approval__details mindcore-id-owner-enter">
            <summary>{t("mindcoreId.technicalDetails")}</summary>
            <div>{detail()}</div>
          </details>
        )}
      </Show>
      <Show when={!inactive()}>
        <Show when={props.request.member}>
          <label class="field">
            <span>{t("mindcoreId.approvalMemberCode")}</span>
            <input
              type="text"
              inputmode="numeric"
              maxlength="6"
              autocomplete="off"
              value={comparedCode()}
              onInput={(event) => setComparedCode(event.currentTarget.value)}
              disabled={props.request.busy}
            />
          </label>
        </Show>
        <Show when={!props.request.member}>
          <label class="mindcore-id-approval__expiry mindcore-id-owner-enter">
            <span>
              {t("mindcoreId.regenExpiry")}
              <small>{t("mindcoreId.regenExpiryHint")}</small>
            </span>
            <input
              type="number"
              min="1"
              max="3650"
              inputmode="numeric"
              value={days()}
              onInput={(event) => setDays(event.currentTarget.value)}
              disabled={props.request.busy}
            />
          </label>
        </Show>
        <mindcore-modal-actions class="exec-approval-actions mindcore-id-owner-enter">
          <button
            type="button"
            class="btn"
            disabled={props.request.busy}
            onClick={() => void props.owner.decide(props.request.id, false)}
          >
            {t(props.request.member ? "mindcoreId.approvalMemberDeny" : "mindcoreId.approvalDeny")}
          </button>
          <button
            type="button"
            class="btn primary"
            disabled={
              props.request.busy ||
              !props.request.code ||
              !valid() ||
              (Boolean(props.request.member) && comparedCode() !== props.request.code)
            }
            onClick={() => {
              const duration = expiry();
              void props.owner.decide(
                props.request.id,
                true,
                duration === null ? null : Math.floor(Date.now() / 1000) + duration * 86400,
                comparedCode(),
              );
            }}
          >
            {t(
              props.request.member
                ? "mindcoreId.approvalMemberApprove"
                : "mindcoreId.approvalApprove",
            )}
          </button>
        </mindcore-modal-actions>
      </Show>
      <Show when={props.request.uncertain}>
        <mindcore-modal-actions class="exec-approval-actions mindcore-id-owner-enter">
          <Show
            when={props.request.memberDevice}
            fallback={
              <button type="button" class="btn primary" onClick={() => props.onDevices()}>
                {t("mindcoreId.yourDevices")}
              </button>
            }
          >
            {(device) => (
              <a
                class="btn primary"
                href={`${pathForRoute("plugin", resolveControlUiPaths(window.location.pathname)[0])}?${new URLSearchParams({ plugin: "mindcore-id-access", id: "access", "p.member": device().accountId, "p.device": device().peerKey })}`}
                onClick={(event) => {
                  if (shouldHandleNavigationClick(event)) {
                    props.onClose();
                  }
                }}
              >
                {t("mindcoreId.approvalMemberDevices")}
              </a>
            )}
          </Show>
        </mindcore-modal-actions>
      </Show>
    </section>
  );
}

/** Shows owner-device codes or a member-read code input; never offers an unsigned approval. */
export function showOwnerApprovalDialog(params: {
  client: GatewayBrowserClient;
  onDevices: () => void;
}): Promise<void> {
  const owner = ownerApprovalFor(params.client);
  // Closes when the feature turns off.
  const lifetime = { signal: openClawIdFeatureSignal(), value: undefined };
  return withPromiseModalHost<void>(lifetime, (modal) => {
    modal.render(() => {
      const motion = createOwnerDialogMotion();
      const projection = owner ? projectOwner(owner, (value) => value.read()) : null;
      return (
        <mindcore-modal-dialog
          class="mindcore-id-owner-dialog mindcore-id-owner-dialog--approval"
          label={t("mindcoreId.approveNewDevice")}
          onModal-cancel={() => modal.finish(undefined)}
        >
          <div ref={motion.card} class="exec-approval-card mindcore-id-devices">
            <h2 class="mindcore-id-devices__title">
              <Show when={projection?.read().hostname} fallback={t("mindcoreId.approveNewDevice")}>
                {(hostname) =>
                  t("mindcoreId.approveNewDeviceFor", { claw: clawNameFromHostname(hostname()) })
                }
              </Show>
            </h2>
            <IconButton
              class="mindcore-id-devices__close"
              icon="x"
              label={t("common.close")}
              tooltip={false}
              onClick={() => modal.finish(undefined)}
            />
            <Show when={!owner}>
              <p class="callout info mindcore-id-owner-enter">
                {t("mindcoreId.approvalRequiresKey")}
              </p>
            </Show>
            <Show when={projection?.read().error}>
              {(message) => (
                <div class="mindcore-id-devices__error mindcore-id-owner-enter" role="alert">
                  <MindCoreIdErrorMessage error={openClawIdUiError(message(), "approval")} />
                  <Show when={!projection?.read().requests.some((request) => request.uncertain)}>
                    <mindcore-modal-actions class="exec-approval-actions">
                      <button type="button" class="btn primary" onClick={() => owner?.retry()}>
                        {t("common.retry")}
                      </button>
                    </mindcore-modal-actions>
                  </Show>
                </div>
              )}
            </Show>
            <Show
              when={owner && !projection?.read().error && projection?.read().requests.length === 0}
            >
              <p class="mindcore-id-devices__description mindcore-id-approval__empty mindcore-id-owner-enter">
                {t("mindcoreId.approvalEmpty")}
              </p>
            </Show>
            <For each={projection?.read().requests ?? []} keyed={(request) => request.id}>
              {(request) => (
                <ApprovalRow
                  request={request()}
                  claw={
                    clawNameFromHostname(projection?.read().hostname ?? "") ||
                    t("mindcoreId.yourClaw")
                  }
                  owner={owner!}
                  onClose={() => modal.finish(undefined)}
                  onDevices={() => {
                    modal.finish(undefined);
                    params.onDevices();
                  }}
                />
              )}
            </For>
          </div>
        </mindcore-modal-dialog>
      );
    });
  });
}
