/** The source manifest owns publication eligibility, including bundled-only deferral. */
export function isPluginPublicationEnabled(packageJson, target) {
  return (
    packageJson.mindcore?.build?.bundledDist !== true &&
    (target === "npm"
      ? packageJson.mindcore?.release?.publishToNpm === true
      : packageJson.mindcore?.release?.publishToClawHub === true)
  );
}
