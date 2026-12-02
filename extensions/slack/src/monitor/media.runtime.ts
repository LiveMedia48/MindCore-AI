import { createSubsystemLogger } from "mindcore/plugin-sdk/runtime-env";

export const slackMediaLog = createSubsystemLogger("gateway/channels/slack").child("media");
export { fetchWithRuntimeDispatcher } from "mindcore/plugin-sdk/runtime-fetch";
export type { FetchLike } from "mindcore/plugin-sdk/media-runtime";
export { captureChannelReadAuthority } from "mindcore/plugin-sdk/fetch-runtime";
export { saveRemoteMedia, unlinkIfExists } from "mindcore/plugin-sdk/media-runtime";
