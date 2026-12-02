import { definePluginEntry } from "mindcore/plugin-sdk/plugin-entry";

/**
 * MindCore ID Access page. The plugin only ships a Control UI page;
 * invites, approvals and removals are owner-signed statements it sends to the
 * Gateway's own mindcoreId.* methods, so it registers nothing on the Gateway.
 */
export default definePluginEntry({
  id: "mindcore-id-access",
  name: "MindCore ID people",
  description: "Invite people to this claw, approve their requests, see and remove members.",
  register() {},
});
