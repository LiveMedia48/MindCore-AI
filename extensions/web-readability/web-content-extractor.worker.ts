import type {
  WebContentExtractionRequest,
  WebContentExtractionResult,
} from "mindcore/plugin-sdk/web-content-extractor";
import { serveWorkerTasks } from "mindcore/plugin-sdk/worker-task-server";
import { extractReadabilityContent } from "./web-content-extractor.runtime.js";

serveWorkerTasks<WebContentExtractionResult | null, WebContentExtractionRequest>(
  extractReadabilityContent,
);
