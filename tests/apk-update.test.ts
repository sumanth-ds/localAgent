import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildApkFileName,
  compareVersions,
  formatBytes,
  formatSpeed,
  isNewerVersion,
  isTerminalDownloadState,
  mapNativeStatus,
  normalizeVersion,
  selectReleaseApkAsset,
  toLatestRelease,
  type GitHubReleaseAsset,
} from '../src/engine/updates/releaseUtils';

test('version comparison handles release tags and pre-releases', () => {
  assert.equal(compareVersions('v1.2.3', '1.2.2'), 1);
  assert.equal(compareVersions('1.0.0', 'v1.0.0'), 0);
  assert.equal(compareVersions('1.0.0-beta.1', '1.0.0'), -1);
  assert.equal(compareVersions('1.10.0', '1.9.9'), 1);
  assert.equal(isNewerVersion('v1.0.2', '1.0.1'), true);
  assert.equal(isNewerVersion('1.0.1', '1.0.1'), false);
  assert.equal(isNewerVersion('v1.0.1-build.42', '1.0.1-build.39'), true);
  assert.equal(isNewerVersion('v1.0.1-build.42', '1.0.1-build.9'), true);
  assert.equal(isNewerVersion('v1.0.1-build.39', '1.0.1-build.39'), false);
  assert.equal(isNewerVersion('v1.0.1-build.39', '1.0.1-build.42'), false);
  assert.equal(isNewerVersion('v1.0.1-build.42', '1.0.1'), true);
  assert.equal(normalizeVersion(' V2.0.0+build.4 '), '2.0.0');
});

test('release asset selection only accepts a signed release APK over HTTPS', () => {
  const assets: GitHubReleaseAsset[] = [
    { name: 'app-debug.apk', browser_download_url: 'https://github.com/x/debug.apk', size: 10 },
    { name: 'app-unsigned.apk', browser_download_url: 'https://github.com/x/unsigned.apk', size: 10 },
    { name: 'app-release.apk', browser_download_url: 'https://github.com/x/app-release.apk', size: 4096 },
    { name: 'release.apk', browser_download_url: 'http://insecure/app.apk', size: 10 },
  ];

  const selected = selectReleaseApkAsset(assets);
  assert.ok(selected);
  assert.equal(selected?.name, 'app-release.apk');
  assert.equal(selected?.sizeBytes, 4096);

  assert.equal(
    selectReleaseApkAsset([{ name: 'app-debug.apk', browser_download_url: 'https://x/app-debug.apk' }]),
    null
  );
  assert.equal(selectReleaseApkAsset(undefined), null);
});

test('latest release extraction requires an installable APK asset', () => {
  const release = toLatestRelease({
    tag_name: 'v1.4.0',
    name: 'K Voice 1.4.0',
    body: 'Faster downloads',
    published_at: '2026-01-02T03:04:05Z',
    assets: [
      { name: 'app-release.apk', browser_download_url: 'https://github.com/x/app-release.apk', size: 1234 },
    ],
  });

  assert.ok(release);
  assert.equal(release?.version, '1.4.0');
  assert.equal(release?.apk.name, 'app-release.apk');
  assert.equal(release?.notes, 'Faster downloads');

  assert.equal(
    toLatestRelease({
      tag_name: 'v1.4.0',
      assets: [{ name: 'notes.txt', browser_download_url: 'https://github.com/x/notes.txt' }],
    }),
    null
  );
});

test('download status mapping and filenames are deterministic', () => {
  assert.equal(mapNativeStatus('pending'), 'queued');
  assert.equal(mapNativeStatus('running'), 'downloading');
  assert.equal(mapNativeStatus('paused'), 'paused');
  assert.equal(mapNativeStatus('successful'), 'completed');
  assert.equal(mapNativeStatus('failed'), 'failed');
  assert.equal(mapNativeStatus('mystery'), 'failed');

  assert.equal(buildApkFileName('v1.2.0'), 'K-Voice-1.2.0.apk');
  assert.equal(buildApkFileName(' 1.2.0+release '), 'K-Voice-1.2.0.apk');
  assert.equal(buildApkFileName('v1.2 beta'), 'K-Voice-1.2-beta.apk');

  assert.equal(isTerminalDownloadState('completed'), true);
  assert.equal(isTerminalDownloadState('failed'), true);
  assert.equal(isTerminalDownloadState('downloading'), false);
});

test('byte and speed formatting stays readable', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(1536), '1.5 KB');
  assert.equal(formatBytes(5 * 1024 * 1024), '5.0 MB');
  assert.equal(formatSpeed(0), '');
  assert.equal(formatSpeed(1024 * 1024), '1.0 MB/s');
});

test('installed build version is not treated as newer than release tag without build suffix', () => {
  // When app is updated to 1.2.0-build.45 from release 1.2.0, !isNewerVersion triggers APK cleanup.
  assert.equal(isNewerVersion('1.2.0', '1.2.0-build.45'), false);
  assert.equal(isNewerVersion('1.2.0', '1.2.0'), false);
  assert.equal(isNewerVersion('1.2.1', '1.2.0-build.45'), true);
});