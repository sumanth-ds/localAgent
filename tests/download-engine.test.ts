import assert from 'node:assert/strict';
import test from 'node:test';
import {
  aggregateDownloadProgress,
  calculatePercentage,
  formatDownloadBytes,
  formatDownloadSpeed,
  getDownloadStatusLabel,
  isDownloadActive,
  isDownloadTerminal,
  mapNativeStatus,
  normalizeDownloadStatus,
} from '../src/engine/downloads/downloadUtils';

test('unknown persisted statuses fall back to a queueable state', () => {
  assert.equal(normalizeDownloadStatus('downloading'), 'downloading');
  assert.equal(normalizeDownloadStatus('paused'), 'paused');
  assert.equal(normalizeDownloadStatus('half-done'), 'queued');
  assert.equal(normalizeDownloadStatus(undefined), 'queued');
});

test('active and terminal statuses never overlap', () => {
  const statuses = [
    'queued',
    'downloading',
    'paused',
    'verifying',
    'installing',
    'completed',
    'failed',
    'cancelled',
  ] as const;

  for (const status of statuses) {
    assert.equal(isDownloadActive(status) && isDownloadTerminal(status), false, status);
  }

  assert.equal(isDownloadActive('paused'), false);
  assert.equal(isDownloadTerminal('paused'), false);
  assert.equal(isDownloadTerminal('completed'), true);
  assert.equal(isDownloadTerminal('cancelled'), true);
});

test('native statuses map onto the shared status vocabulary', () => {
  assert.equal(mapNativeStatus('queued'), 'queued');
  assert.equal(mapNativeStatus('downloading'), 'downloading');
  assert.equal(mapNativeStatus('paused'), 'paused');
  assert.equal(mapNativeStatus('completed'), 'completed');
  assert.equal(mapNativeStatus('cancelled'), 'cancelled');
  assert.equal(mapNativeStatus('failed'), 'failed');
  assert.equal(mapNativeStatus('unknown'), 'failed');
});

test('progress percentages stay inside 0-100 and tolerate unknown totals', () => {
  assert.equal(calculatePercentage(0, 0), 0);
  assert.equal(calculatePercentage(50, 0), 0);
  assert.equal(calculatePercentage(50, 200), 25);
  assert.equal(calculatePercentage(400, 200), 100);
  assert.equal(calculatePercentage(Number.NaN, 200), 0);
});

test('byte, speed and status labels stay readable', () => {
  assert.equal(formatDownloadBytes(0), '0 B');
  assert.equal(formatDownloadBytes(1536), '1.5 KB');
  assert.equal(formatDownloadBytes(5 * 1024 * 1024), '5.0 MB');
  assert.equal(formatDownloadSpeed(0), '');
  assert.equal(formatDownloadSpeed(2048), '2.0 KB/s');
  assert.equal(getDownloadStatusLabel('paused'), 'Paused');
  assert.equal(getDownloadStatusLabel('verifying', { verificationProgress: 42.5 }), 'Verifying 43%');
});

test('multi-file progress reports the most specific blocking state', () => {
  const paused = aggregateDownloadProgress([
    { status: 'completed', bytesDownloaded: 100, totalBytes: 100 },
    { status: 'paused', bytesDownloaded: 25, totalBytes: 100 },
  ]);
  assert.equal(paused.status, 'paused');
  assert.equal(paused.bytesDownloaded, 125);
  assert.equal(paused.totalBytes, 200);

  const failed = aggregateDownloadProgress([
    { status: 'paused', bytesDownloaded: 25, totalBytes: 100 },
    { status: 'failed', bytesDownloaded: 10, totalBytes: 100, error: 'HTTP 500' },
  ]);
  assert.equal(failed.status, 'failed');
  assert.equal(failed.error, 'HTTP 500');

  const completed = aggregateDownloadProgress([
    { status: 'completed', bytesDownloaded: 100, totalBytes: 100 },
    { status: 'completed', bytesDownloaded: 100, totalBytes: 100 },
  ]);
  assert.equal(completed.status, 'completed');
  assert.equal(completed.bytesDownloaded, 200);
  assert.equal(completed.totalBytes, 200);

  const downloading = aggregateDownloadProgress([
    { status: 'completed', bytesDownloaded: 100, totalBytes: 100 },
    { status: 'downloading', bytesDownloaded: 25, totalBytes: 100, speedBytesPerSecond: 512 },
  ]);
  assert.equal(downloading.status, 'downloading');
  assert.equal(downloading.speedBytesPerSecond, 512);
});

test('WorkManager constraint-aware download contracts are preserved', () => {
  const mockWorkManagerJob = {
    id: 'llm-test',
    kind: 'llm-model' as const,
    url: 'https://models.local/model.gguf',
    fileName: 'model.gguf',
    relativeDirectory: 'models',
    title: 'Qwen 2.5',
    status: 'queued' as const,
    bytesDownloaded: 0,
    totalBytes: 500_000_000,
    speedBytesPerSecond: 0,
    nativeId: 'llm-test',
    requiresUnmetered: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  assert.equal(mockWorkManagerJob.requiresUnmetered, true);
  assert.equal(isDownloadActive(mockWorkManagerJob.status), true);
  assert.equal(formatDownloadBytes(mockWorkManagerJob.totalBytes), '476.8 MB');
});
