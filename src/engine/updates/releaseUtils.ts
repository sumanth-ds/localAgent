/**
 * Pure helpers for the in-app release updater. Kept free of React Native and
 * native imports so they can be unit-tested in Node.
 */

export type ApkDownloadState =
  | 'queued'
  | 'downloading'
  | 'paused'
  | 'verifying'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface ReleaseApkAsset {
  name: string;
  url: string;
  sizeBytes: number;
}

export interface GitHubReleaseAsset {
  name?: string;
  browser_download_url?: string;
  size?: number;
  content_type?: string;
}

export interface GitHubRelease {
  tag_name?: string;
  name?: string;
  body?: string;
  published_at?: string;
  prerelease?: boolean;
  draft?: boolean;
  assets?: GitHubReleaseAsset[];
}

export interface LatestRelease {
  version: string;
  tagName: string;
  name: string;
  notes: string;
  publishedAt: string | null;
  apk: ReleaseApkAsset;
}

export const RELEASE_APK_NAME = 'app-release.apk';

export function normalizeVersion(value: string): string {
  return value.trim().replace(/^v/i, '').split('+')[0];
}

interface ParsedVersion {
  numbers: number[];
  prerelease: string | null;
  buildNumber: number | null;
}

function parseVersion(value: string): ParsedVersion {
  const normalized = normalizeVersion(value || '0.0.0');
  const dashIndex = normalized.indexOf('-');
  const core = dashIndex >= 0 ? normalized.slice(0, dashIndex) : normalized;
  const suffix = dashIndex >= 0 ? normalized.slice(dashIndex + 1) : null;

  let prerelease: string | null = suffix;
  let buildNumber: number | null = null;
  if (suffix) {
    const buildMatch = suffix.match(/^build\.(\d+)$/i);
    if (buildMatch) {
      buildNumber = Number.parseInt(buildMatch[1], 10);
      prerelease = null;
    } else {
      const trailingBuild = suffix.match(/^(.*)-build\.(\d+)$/i);
      if (trailingBuild) {
        prerelease = trailingBuild[1] || null;
        buildNumber = Number.parseInt(trailingBuild[2], 10);
      }
    }
  }

  const numbers = core.split('.').map((part) => {
    const match = part.match(/\d+/);
    return match ? Number.parseInt(match[0], 10) : 0;
  });
  while (numbers.length < 3) numbers.push(0);
  return { numbers, prerelease, buildNumber };
}

/** Returns -1, 0 or 1 for a < b, a === b, a > b. */
export function compareVersions(a: string, b: string): number {
  const left = parseVersion(a);
  const right = parseVersion(b);
  const length = Math.max(left.numbers.length, right.numbers.length);

  for (let index = 0; index < length; index += 1) {
    const l = left.numbers[index] ?? 0;
    const r = right.numbers[index] ?? 0;
    if (l !== r) return l > r ? 1 : -1;
  }

  if (left.prerelease !== right.prerelease) {
    if (left.prerelease === null) return 1;
    if (right.prerelease === null) return -1;
    return left.prerelease > right.prerelease ? 1 : -1;
  }

  if (left.buildNumber !== right.buildNumber) {
    if (left.buildNumber === null) return -1;
    if (right.buildNumber === null) return 1;
    return left.buildNumber > right.buildNumber ? 1 : -1;
  }

  return 0;
}

export function isNewerVersion(latest: string, current: string): boolean {
  return compareVersions(latest, current) > 0;
}

/**
 * Chooses the signed release APK only. Debug/unsigned/universal artifacts are
 * deliberately ignored so the updater never installs a developer build.
 */
export function selectReleaseApkAsset(
  assets: GitHubReleaseAsset[] | undefined
): ReleaseApkAsset | null {
  if (!Array.isArray(assets)) return null;

  const candidates = assets.filter((asset) => {
    const name = (asset.name ?? '').toLowerCase();
    const url = asset.browser_download_url ?? '';
    if (!name.endsWith('.apk')) return false;
    if (!url.startsWith('https://')) return false;
    if (name.includes('debug')) return false;
    if (name.includes('unsigned')) return false;
    return true;
  });

  if (candidates.length === 0) return null;

  const preferred =
    candidates.find((asset) => (asset.name ?? '').toLowerCase() === RELEASE_APK_NAME) ??
    candidates.find((asset) => (asset.name ?? '').toLowerCase().includes('release')) ??
    candidates[0];

  return {
    name: preferred.name as string,
    url: preferred.browser_download_url as string,
    sizeBytes: typeof preferred.size === 'number' && preferred.size > 0 ? preferred.size : 0,
  };
}

export function toLatestRelease(release: GitHubRelease | null | undefined): LatestRelease | null {
  if (!release || typeof release.tag_name !== 'string') return null;
  const apk = selectReleaseApkAsset(release.assets);
  if (!apk) return null;

  return {
    version: normalizeVersion(release.tag_name),
    tagName: release.tag_name,
    name: typeof release.name === 'string' && release.name.trim() ? release.name.trim() : release.tag_name,
    notes: typeof release.body === 'string' ? release.body.trim() : '',
    publishedAt: typeof release.published_at === 'string' ? release.published_at : null,
    apk,
  };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 10 || unit === 0 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

export function formatSpeed(bytesPerSecond: number): string {
  if (!Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) return '';
  return `${formatBytes(bytesPerSecond)}/s`;
}

export function mapNativeStatus(status: string): ApkDownloadState {
  switch (status) {
    case 'pending':
      return 'queued';
    case 'running':
    case 'downloading':
      return 'downloading';
    case 'paused':
      return 'paused';
    case 'successful':
    case 'completed':
      return 'completed';
    case 'failed':
      return 'failed';
    default:
      return 'failed';
  }
}

export function buildApkFileName(version: string): string {
  const safeVersion = normalizeVersion(version).replace(/[^0-9A-Za-z._-]/g, '-');
  return `K-Voice-${safeVersion || 'update'}.apk`;
}

export function isTerminalDownloadState(state: ApkDownloadState): boolean {
  return state === 'completed' || state === 'failed' || state === 'cancelled';
}