import {
  approvalReaderSessionPolicy,
  listVisiblePendingApprovalRequests,
} from "./approval-record-lookup.js";
import type { GatewayRequestHandlers } from "./types.js";

export const systemAgentApprovalHandlers: GatewayRequestHandlers = {
  "mindcore.approval.list": async ({ respond, client, context }) => {
    const manager = context.systemAgentApprovalManager;
    respond(
      true,
      manager
        ? await listVisiblePendingApprovalRequests({
            manager,
            client,
            ...approvalReaderSessionPolicy(client, context.getRuntimeConfig),
          })
        : [],
      undefined,
    );
  },
};
