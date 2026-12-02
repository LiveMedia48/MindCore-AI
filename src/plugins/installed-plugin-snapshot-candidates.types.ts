import type { MindCoreStateLeaseIdentity } from "../state/mindcore-state-lease.types.js";
import type { PluginSourceSnapshotDescriptor } from "./plugin-source-snapshot.types.js";

export type PluginSnapshotCandidateOperation = {
  "plugins.metadata.index.snapshotCandidates": {
    input: {
      identity: MindCoreStateLeaseIdentity;
      operation: "read" | "retain" | "release";
      candidates: PluginSourceSnapshotDescriptor[];
    };
    output: PluginSourceSnapshotDescriptor[];
  };
};
