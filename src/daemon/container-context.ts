import { normalizeOptionalString } from "@openclaw/normalization-core/string-coerce";

export function resolveDaemonContainerContext(
  env: Record<string, string | undefined> = process.env,
): string | null {
  return (
    normalizeOptionalString(env.MINDCORE_CONTAINER_HINT) ||
    normalizeOptionalString(env.MINDCORE_CONTAINER) ||
    null
  );
}
