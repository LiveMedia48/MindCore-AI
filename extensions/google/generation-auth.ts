import type { ImageGenerationRequest } from "mindcore/plugin-sdk/image-generation";
import { resolveApiKeyForProvider } from "mindcore/plugin-sdk/provider-auth-runtime";

export async function resolveGoogleGenerationApiKey(
  req: Pick<ImageGenerationRequest, "cfg" | "agentDir" | "authStore">,
): Promise<string> {
  const { apiKey } = await resolveApiKeyForProvider({
    provider: "google",
    cfg: req.cfg,
    agentDir: req.agentDir,
    store: req.authStore,
  });
  if (!apiKey) {
    throw new Error("Google API key missing");
  }
  return apiKey;
}
