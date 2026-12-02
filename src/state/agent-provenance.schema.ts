import { createMindCoreStateSchemaEnsurer } from "./mindcore-state-feature-schema-ensure.js";

export const ensureAgentProvenanceSchema = createMindCoreStateSchemaEnsurer({
  table: "agent_provenance",
  operationLabel: "agent-provenance.schema.ensure",
});
