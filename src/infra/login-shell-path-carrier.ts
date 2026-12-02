/** Carry a PATH prefix through shell startup without interpolating it as shell code. */
export function prependShellPath(
  command: string,
  env: Record<string, string | undefined>,
  prefix: string,
): string {
  env.MINDCORE_PREPEND_PATH = prefix;
  return `export PATH="\${MINDCORE_PREPEND_PATH}\${PATH:+:$PATH}"; unset MINDCORE_PREPEND_PATH; ${command}`;
}
