import type { Selectable } from "kysely";
import type { DB as MindCoreStateKyselyDatabase } from "../../../state/mindcore-state-db.generated.js";

export type SubagentRunSqliteRow = Selectable<MindCoreStateKyselyDatabase["subagent_runs"]>;
