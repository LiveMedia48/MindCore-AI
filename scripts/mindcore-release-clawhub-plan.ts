#!/usr/bin/env -S node --import tsx
import { pathToFileURL } from "node:url";
import {
  buildMindCoreReleaseClawHubPlan,
  parseMindCoreReleaseClawHubPlanArgs,
} from "./lib/mindcore-release-clawhub-plan.ts";

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const args = parseMindCoreReleaseClawHubPlanArgs(process.argv.slice(2));
  const plan = await buildMindCoreReleaseClawHubPlan(args);
  console.log(JSON.stringify(plan, null, 2));
}
