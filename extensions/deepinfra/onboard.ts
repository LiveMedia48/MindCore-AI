import {
  createAliasOnlyPresetAppliers,
  type MindCoreConfig,
} from "mindcore/plugin-sdk/provider-onboard";
import { DEEPINFRA_DEFAULT_MODEL_REF } from "./provider-static-catalog.js";

export function applyDeepInfraConfig(
  cfg: MindCoreConfig,
  modelRef: string = DEEPINFRA_DEFAULT_MODEL_REF,
): MindCoreConfig {
  return createAliasOnlyPresetAppliers({ modelRef, alias: "DeepInfra" }).applyConfig(cfg);
}
