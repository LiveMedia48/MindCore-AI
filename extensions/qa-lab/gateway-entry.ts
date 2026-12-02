import { definePluginEntry } from "mindcore/plugin-sdk/plugin-entry";
import { qaLabGatewayDefinition } from "./src/gateway-registration.js";

export default definePluginEntry(qaLabGatewayDefinition);
