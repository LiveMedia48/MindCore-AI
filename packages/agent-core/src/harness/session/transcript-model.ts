export const MINDCORE_TRANSCRIPT_ARTIFACT_PROVIDER = "mindcore" as const;

/** Transcript authorship is not an inference model, even when the message is replayable. */
export function isTranscriptArtifactProvider(provider: unknown): boolean {
  return provider === MINDCORE_TRANSCRIPT_ARTIFACT_PROVIDER;
}
