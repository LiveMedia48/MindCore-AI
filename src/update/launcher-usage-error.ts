export function reportLauncherUsageError(exitCode: number): void {
  if (exitCode !== 0 && process.env.MINDCORE_LAUNCHER_IPC === "1" && process.connected) {
    process.send?.({ type: "mindcore.usage-error", exitCode }, () => {});
  }
}
