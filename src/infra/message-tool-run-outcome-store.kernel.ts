import type { Insertable } from "kysely";
import type { DB as MindCoreAgentKyselyDatabase } from "../state/mindcore-agent-db.generated.js";

export type MessageToolRunOutcomeInsert = Insertable<
  MindCoreAgentKyselyDatabase["message_tool_run_outcomes"]
>;
