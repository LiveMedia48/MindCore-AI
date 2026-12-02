/** Type-only runtime bridge for original TypeScript compiled into the standalone image. */
export function createStandaloneSourceGlobals() {
  return `import type { Dirent, PathLike, Stats } from "node:fs";
import type { createRequire } from "node:module";

type StandaloneImageScope = {
  rootDir: string;
  relativePath: string;
  rootRealPath?: string;
};
type StandaloneImageEntry = {
  ok: true;
  path: string;
  rootRealPath: string;
  exists: true;
};
type StandaloneImageFile = {
  ok: true;
  path: string;
  rootRealPath: string;
  contents: Buffer;
  hash: string;
  signature: { size: number; mtimeMs: number; ctimeMs: number };
};
type StandaloneFileScope = {
  rootPath: string;
  rootRealPath?: string;
} & ({ filePath: string; absolutePath?: string } | { absolutePath: string; filePath?: string });
type StandaloneOperationArtifact = {
  rootDir: string;
  hasSource(source: string): boolean;
  resolve(source: string, rejectHardlinks?: boolean): string;
  prepareModule(filename: string): string[];
  linkHost(hostRoot: string): void;
  dispose(): void;
  disposeAsync(): Promise<void>;
};
type StandaloneNativeRequire = {
  (parent: string, specifier: string): unknown;
  resolve(parent: string, ...args: Parameters<NodeJS.RequireResolve>): string;
};

declare global {
  var __mindcoreStandaloneRootUrl: string;
  var __mindcoreStandaloneUnrenderedModuleUrl: (marker: string) => string;
  var __mindcoreStandaloneExternalModulePath: (pathname: string) => string | undefined;
  var __mindcoreStandaloneExternalModuleResolution: (pathname: string) => { path: string; namespace: string };
  var __mindcoreStandaloneEmbeddedPath: (pathname: string) => string | undefined;
  var __mindcoreStandaloneOriginalPath: (filename: string) => string;
  var __mindcoreStandaloneResolve: (parent: string, specifier: string, from?: string) => string;
  var __mindcoreStandaloneImport: <T>(
    parent: string,
    specifier: string,
    options: ImportCallOptions | undefined,
    original: () => Promise<T>,
  ) => Promise<T>;
  var __mindcoreStandaloneCreateRequire: (
    create: typeof createRequire,
    ...args: Parameters<typeof createRequire>
  ) => ReturnType<typeof createRequire>;
  var __mindcoreStandaloneNativePath: (relative: string) => string;
  var __mindcoreStandaloneNativeResolve: (parent: string, specifier: unknown) => string | undefined;
  var __mindcoreStandaloneNativeResolvePaths: (parent: string, specifier: unknown) => string[] | undefined;
  var __mindcoreStandaloneNativeRequire: StandaloneNativeRequire;

  var __mindcoreStandaloneImageStat: (filename: PathLike, lstat?: boolean) => Stats | undefined;
  var __mindcoreStandaloneImageLstat: (filename: PathLike) => Stats | undefined;
  var __mindcoreStandaloneImageExists: (filename: PathLike) => boolean | undefined;
  var __mindcoreStandaloneImageRealpath: (filename: PathLike) => string | undefined;
  var __mindcoreStandaloneImageDirectory: (directory: string, read: () => Dirent[]) => Dirent[];
  var __mindcoreStandaloneImageCheck: <T extends StandaloneImageScope>(params: T) => StandaloneImageEntry | undefined;
  var __mindcoreStandaloneImageRead: <T extends StandaloneImageScope>(params: T) => StandaloneImageFile | undefined;
  var __mindcoreStandaloneModuleOpen: <T extends StandaloneFileScope>(params: T) => StandaloneImageEntry | undefined;
  var __mindcoreStandaloneHookEntry: <T extends { rootPath: string; absolutePath: string; source: string }>(params: T) => { ok: true; path: string } | undefined;
  var __mindcoreStandaloneSqliteWorkerModule: (sourceUrl: URL) => { modulePath: string; moduleUrl: string } | undefined;
  var __mindcoreStandaloneDoctorHash: (filename: string) => string | undefined;

  var __mindcoreStandaloneLoadPluginModule: (target: string) => { moduleExport: unknown } | undefined;
  var __mindcoreStandaloneCaptureOperationArtifact: (
    capture: (rootDir: string, selected?: string | readonly string[]) => StandaloneOperationArtifact,
    rootDir: string,
    selected?: string | readonly string[],
  ) => StandaloneOperationArtifact;
  var __mindcoreStandaloneFingerprintArtifact: <T extends { origin: string; rootDir: string; source?: string; sourcePreferred?: boolean }>(record: T) => string | undefined;
}
`;
}
