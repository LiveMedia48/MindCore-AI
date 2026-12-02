// Runs test-projects with an explicit high worker budget for max-throughput checks.
process.env.MINDCORE_VITEST_MAX_WORKERS = "8";

await import("./test-projects.mts");
