import { parse as parseSemver, type SemVer } from "semver";
import {
  compareMindCoreSemver,
  isMindCoreCorrectionSemver,
  normalizeLegacyDotBetaVersion,
} from "../infra/semver.js";

/** Parses stable, prerelease, and legacy dot-beta MindCore versions. */
function parseMindCoreVersion(raw: string | null | undefined): SemVer | null {
  if (!raw) {
    return null;
  }
  const normalized = normalizeLegacyDotBetaVersion(raw.trim());
  return parseSemver(normalized);
}

export function normalizeMindCoreVersionBase(raw: string | null | undefined): string | null {
  const parsed = parseMindCoreVersion(raw);
  if (!parsed) {
    return null;
  }
  return `${parsed.major}.${parsed.minor}.${parsed.patch}`;
}

export function compareMindCoreVersions(
  a: string | null | undefined,
  b: string | null | undefined,
): number | null {
  const parsedA = parseMindCoreVersion(a);
  const parsedB = parseMindCoreVersion(b);
  if (!parsedA || !parsedB) {
    return null;
  }
  return compareMindCoreSemver(parsedA, parsedB);
}

export function shouldWarnOnTouchedVersion(
  current: string | null | undefined,
  touched: string | null | undefined,
): boolean {
  const parsedCurrent = parseMindCoreVersion(current);
  const parsedTouched = parseMindCoreVersion(touched);
  if (parsedCurrent && parsedTouched && parsedCurrent.compareMain(parsedTouched) === 0) {
    if (parsedTouched.prerelease.length === 0 || isMindCoreCorrectionSemver(parsedTouched)) {
      return false;
    }
  }
  return parsedCurrent !== null && parsedTouched !== null
    ? compareMindCoreSemver(parsedCurrent, parsedTouched) < 0
    : false;
}
