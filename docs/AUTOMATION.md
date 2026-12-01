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

Add a recurring cron job with a five-field expression and an IANA timezone:

```bash
pnpm dev automation cron-add weekday-briefing "0 9 * * 1-5" '{"type":"agent.prompt","chatId":"123456789","prompt":"Give me a concise weekday briefing."}' Asia/Kolkata
```

The cron parser supports lists, ranges, steps, wildcards, and standard day-of-month/day-of-week OR semantics when both are restricted. Times are evaluated in the selected timezone.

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
- One-shot, recurring interval, and five-field cron jobs are supported. Cron jobs accept an IANA timezone and compute their next local occurrence.
- Failed jobs are retried after a configurable fixed delay.
- Recurring interval jobs skip missed intervals and schedule the next run relative to execution time. Cron jobs skip missed occurrences and schedule the next matching local time after the completed run.
- The scheduler runs in one process; it does not provide distributed locking or leader election.
- Delivery is at-least-once across process crashes: a handler may be repeated if the process exits after performing its action but before the updated job state is persisted. Handlers should therefore be idempotent.
- Job payloads must be JSON-serializable and should not contain secrets.
- CLI commands support adding one-shot/interval jobs, adding cron jobs, listing, cancelling, and running Telegram message or agent-prompt jobs. Web management and a built-in task catalog are future work.
