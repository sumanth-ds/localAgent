import Constants from 'expo-constants';
import { PrivacyNetworkGuard } from '../privacy/PrivacyNetworkGuard';
import {
  normalizeVersion,
  toLatestRelease,
  type GitHubRelease,
  type LatestRelease,
} from './releaseUtils';

const DEFAULT_REPO = 'sumanth-ds/localAgent';
const CACHE_TTL_MS = 5 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 20_000;

const env =
  (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};

export const UPDATE_REPOSITORY = env.EXPO_PUBLIC_UPDATE_REPO?.trim() || DEFAULT_REPO;

let cachedRelease: { at: number; release: LatestRelease } | null = null;

export function getCurrentAppVersion(): string {
  const baseVersion = normalizeVersion(
    Constants.nativeAppVersion ?? Constants.expoConfig?.version ?? '0.0.1'
  );
  const rawBuild =
    Constants.nativeBuildVersion ??
    (Constants.expoConfig?.android?.versionCode !== undefined
      ? String(Constants.expoConfig.android.versionCode)
      : null);
  const buildNum = rawBuild ? Number.parseInt(rawBuild, 10) : NaN;
  if (Number.isFinite(buildNum) && buildNum > 0 && !/-build\.\d+$/i.test(baseVersion)) {
    return `${baseVersion}-build.${buildNum}`;
  }
  return baseVersion;
}

export function formatVersionForDisplay(version: string): string {
  const normalized = normalizeVersion(version);
  const buildMatch = normalized.match(/^(.*)-build\.(\d+)$/i);
  if (buildMatch) {
    return `v${buildMatch[1]} (Build ${buildMatch[2]})`;
  }
  return `v${normalized}`;
}

interface FetchOptions {
  /** Bypass the short-lived in-memory cache. */
  force?: boolean;
}

export class UpdateCheckError extends Error {
  readonly code: 'network' | 'rate_limited' | 'not_found' | 'no_apk' | 'invalid_response';

  constructor(message: string, code: UpdateCheckError['code']) {
    super(message);
    this.name = 'UpdateCheckError';
    this.code = code;
  }
}

/**
 * Reads the newest GitHub release and extracts only the signed
 * `app-release.apk` asset. Never returns a debug or unsigned artifact.
 */
export async function fetchLatestRelease(options: FetchOptions = {}): Promise<LatestRelease> {
  PrivacyNetworkGuard.getInstance().assertEgressPermitted(
    'APP_UPDATE_CHECK',
    `https://api.github.com/repos/${UPDATE_REPOSITORY}/releases/latest`
  );

  if (!options.force && cachedRelease && Date.now() - cachedRelease.at < CACHE_TTL_MS) {
    return cachedRelease.release;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'K-Voice-Updater',
  };
  const token = env.EXPO_PUBLIC_GITHUB_TOKEN?.trim();
  if (token) headers.Authorization = `Bearer ${token}`;

  let response: Response;
  try {
    response = await fetch(`https://api.github.com/repos/${UPDATE_REPOSITORY}/releases/latest`, {
      headers,
      signal: controller.signal,
    });
  } catch (error) {
    const aborted = (error as { name?: string })?.name === 'AbortError';
    throw new UpdateCheckError(
      aborted
        ? 'The update check timed out. Check your connection and try again.'
        : 'Could not reach the update server. Check your connection and try again.',
      'network'
    );
  } finally {
    clearTimeout(timeout);
  }

  if (response.status === 404) {
    throw new UpdateCheckError(
      'You are on the latest available version. No newer update was found.',
      'not_found'
    );
  }

  if (response.status === 403 || response.status === 429) {
    throw new UpdateCheckError(
      'GitHub is rate-limiting update checks. Wait a few minutes and try again.',
      'rate_limited'
    );
  }

  if (!response.ok) {
    throw new UpdateCheckError(
      `The update server responded with HTTP ${response.status}.`,
      'network'
    );
  }

  let payload: GitHubRelease | null = null;
  try {
    payload = (await response.json()) as GitHubRelease;
  } catch {
    throw new UpdateCheckError(
      'The update server returned an unreadable response.',
      'invalid_response'
    );
  }

  const release = toLatestRelease(payload);
  if (!release) {
    throw new UpdateCheckError(
      'No installable APK update is available for this release yet.',
      'no_apk'
    );
  }

  cachedRelease = { at: Date.now(), release };
  return release;
}

/** Test/maintenance helper. */
export function clearReleaseCache(): void {
  cachedRelease = null;
}
