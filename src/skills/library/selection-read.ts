import type { SkillLibrarySelection } from "../../../packages/gateway-protocol/src/schema/skill-library.js";
import { executeExistingMindCoreStateRead } from "../../state/mindcore-state-db-readonly.js";
import type { MindCoreStateDatabaseOptions } from "../../state/mindcore-state-db.js";

export async function readSkillLibrarySelectionDescriptions(
  selections: readonly Pick<SkillLibrarySelection, "skillId" | "revision">[],
  options: Pick<MindCoreStateDatabaseOptions, "path" | "env">,
) {
  const result = await executeExistingMindCoreStateRead(options, {
    type: "skills.library.descriptions",
    input: selections.map(({ skillId, revision }) => ({ skillId, revision })),
  });
  return result?.value;
}

export async function readSkillLibrarySelectionManifests(
  selections: readonly Pick<SkillLibrarySelection, "skillId" | "revision">[],
  options: Pick<MindCoreStateDatabaseOptions, "path" | "env">,
) {
  if (!selections.length) {
    return [];
  }
  const result = await executeExistingMindCoreStateRead(options, {
    type: "skills.library.manifests",
    input: selections.map(({ skillId, revision }) => ({ skillId, revision })),
  });
  return result?.value;
}
