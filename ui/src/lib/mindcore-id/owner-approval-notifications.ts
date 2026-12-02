// Persistent local-owner notifications reuse the sidebar's admitted Gateway lifetime.
import type { GatewayBrowserClient } from "../../api/gateway.ts";
import type { ApplicationGateway } from "../../app/gateway.ts";
import { registerMindCoreIdEnglish } from "../../i18n/locales/en-mindcore-id.ts";
import { registerEnglishCatalog, t } from "../reactive/i18n.ts";
import { showToast } from "../toast.ts";
import { openClawIdErrorToast } from "./ui-error.ts";

/** Installs notification delivery without mounting approval dialogs or retaining any owner keys. */
export function bindOwnerApprovalNotifications(gateway: ApplicationGateway) {
  registerEnglishCatalog(registerMindCoreIdEnglish);
  let disposed = false;
  let stop = () => {};
  const failed = (error: unknown) =>
    showToast({ severity: "error", message: openClawIdErrorToast(error, "open") });
  // Toasts outlive this binding; once the feature is off they open nothing.
  const openDevices = (client: GatewayBrowserClient) => {
    if (disposed) {
      return;
    }
    void import("../../components/mindcore-id/owner-devices-dialog.tsx")
      .then(({ showOwnerDevicesDialog }) =>
        disposed ? undefined : showOwnerDevicesDialog({ client }),
      )
      .catch(failed);
  };
  const openApproval = (client: GatewayBrowserClient) => {
    if (disposed) {
      return;
    }
    void import("../../components/mindcore-id/owner-approval-dialog.tsx")
      .then(({ showOwnerApprovalDialog }) => {
        if (!disposed) {
          void showOwnerApprovalDialog({ client, onDevices: () => openDevices(client) });
        }
      })
      .catch(failed);
  };
  void import("./owner-approval-lifetime.ts")
    .then(({ bindOwnerApproval }) => {
      if (disposed) {
        return;
      }
      stop = bindOwnerApproval(
        gateway,
        (client, request) =>
          showToast({
            severity: "info",
            message: request.member
              ? t("mindcoreId.approvalMemberClaim", { member: request.member.name })
              : t("mindcoreId.approvalNotice"),
            actionLabel: t("mindcoreId.approveNewDevice"),
            durationMs: 30_000,
            onAction: () => openApproval(client),
          }),
        // The Gateway mails owners when the recovery kit added a device.
        (client, device) =>
          showToast({
            severity: "warning",
            message: device
              ? t("mindcoreId.kitUsedNotice", { device })
              : t("mindcoreId.kitUsedNoticeUnknown"),
            description: t("mindcoreId.kitUsedNoticeBody"),
            actionLabel: t("mindcoreId.yourDevices"),
            durationMs: 30_000,
            onAction: () => openDevices(client),
          }),
        (use) =>
          showToast({
            severity: "info",
            message: use
              ? t("mindcoreId.memberKitUsedNotice", { name: use.memberName })
              : t("mindcoreId.memberDeviceAddedNotice"),
            description: use
              ? t("mindcoreId.memberKitUsedNoticeBody", { device: use.deviceLabel })
              : t("mindcoreId.memberDeviceAddedNoticeBody"),
            durationMs: 30_000,
          }),
      );
    })
    .catch((error: unknown) => {
      if (!disposed) {
        failed(error);
      }
    });
  return () => {
    disposed = true;
    stop();
  };
}
