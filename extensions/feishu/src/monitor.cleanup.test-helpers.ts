import { closeMindCoreStateDatabaseForTest } from "mindcore/plugin-sdk/channel-ingress-test-runtime";
import { closeMindCoreStateDatabaseAsync } from "mindcore/plugin-sdk/sqlite-runtime-testing";
import { botOpenIds } from "./monitor.state.js";

export async function cleanupFeishuMonitorStateForTests(): Promise<void> {
  botOpenIds.clear();
  await closeMindCoreStateDatabaseAsync();
  closeMindCoreStateDatabaseForTest();
}
