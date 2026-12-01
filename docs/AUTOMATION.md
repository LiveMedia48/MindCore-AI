# Scheduled Automation

MindCore includes a persistent scheduler library in `src/automation/scheduler.ts`.

## CLI management

Set `MINDCORE_TELEGRAM_BOT_TOKEN` and add a job using a Unix timestamp in milliseconds:

```bash
pnpm dev automation add morning-briefing 1799000000000 '{"type":"agent.prompt","chatId":"123456789","prompt":"Give me a concise morning briefing."}' 86400000
pnpm dev automation list
pnpm dev automation run
```

The `automation run` process executes due jobs and sends the result to the configured Telegram chat. Cancel a job with `pnpm dev automation cancel morning-briefing`. The `telegram.send` payload type sends fixed text; `agent.prompt` runs the configured model and sends its response.

## Library example

```ts
import {
  AutomationScheduler,
  FileScheduledJobStore
} from "./src/automation/scheduler.js";

const store = new FileScheduledJobStore("./.mindcore/automation/jobs.json");
const scheduler = new AutomationScheduler(store);

await scheduler.schedule({
  id: "daily-summary",
  runAt: Date.now() + 60_000,
  intervalMs: 24 * 60 * 60 * 1000,
  payload: { type: "summary", destination: "local" }
});

await scheduler.start(async (job) => {
  // Validate the payload and perform the permitted action.
  console.log("Run scheduled job", job.id, job.payload);
});

// During graceful shutdown:
await scheduler.stop();
```

## Current behavior and limits

- Jobs are stored in a local JSON file and written through a temporary file plus rename.
- One-shot and recurring interval jobs are supported; cron expressions and timezone calendars are not yet supported.
- Failed jobs are retried after a configurable fixed delay.
- Recurring jobs skip missed intervals and schedule the next run relative to the current execution time.
- The scheduler runs in one process; it does not provide distributed locking or leader election.
- Delivery is at-least-once across process crashes: a handler may be repeated if the process exits after performing its action but before the updated job state is persisted. Handlers should therefore be idempotent.
- Job payloads must be JSON-serializable and should not contain secrets.
- Basic CLI commands now support adding, listing, cancelling, and running Telegram message or agent-prompt jobs. Web management and a built-in task catalog are future work.
