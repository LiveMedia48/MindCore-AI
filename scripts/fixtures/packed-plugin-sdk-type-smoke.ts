// Packed Plugin Sdk Type Smoke script supports MindCore repository automation.
import { defineToolPlugin } from "mindcore/plugin-sdk/tool-plugin";
import "./packed-plugin-sdk-setup-consumer.js";
type PublicPluginSdkModules = [
  typeof import("mindcore/plugin-sdk/core"),
  typeof import("mindcore/plugin-sdk/channel-entry-contract"),
  typeof import("mindcore/plugin-sdk/config-contracts"),
  typeof import("mindcore/plugin-sdk/plugin-entry"),
  typeof import("mindcore/plugin-sdk/runtime-env"),
  typeof import("mindcore/plugin-sdk/tool-plugin"),
];

const resolvedModules = null as unknown as PublicPluginSdkModules;
void resolvedModules;
void defineToolPlugin;
