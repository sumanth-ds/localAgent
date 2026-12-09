import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import {
  PrivacyNetworkGuard,
  PrivacyEgressError,
  type NetworkOperation,
} from '../src/engine/privacy/PrivacyNetworkGuard';
import { PIIRedactor } from '../src/engine/privacy/PIIRedactor';
import {
  logModelDownload,
  logBackendDownload,
  logAppUpdateCheck,
  logAppActivity,
} from '../src/engine/privacy/InternalNetworkActivityLogger';
import { LocalDiagnosticsManager } from '../src/engine/privacy/LocalDiagnosticsManager';
import { Logger } from '../src/engine/diagnostics/Logger';
import { usePrivacyAuditStore } from '../src/state/usePrivacyAuditStore';
import { DatabaseSchema } from '../src/engine/storage/DatabaseSchema';
import { DatabaseClient } from '../src/engine/storage/DatabaseClient';

test('1. Strict Zero Involuntary Egress: Prohibits unapproved network operations', () => {
  PrivacyNetworkGuard.resetInstance();
  const guard = PrivacyNetworkGuard.getInstance();
  const prohibitedOps: NetworkOperation[] = [
    'TELEMETRY',
    'USER_AUDIO',
    'TRANSCRIPT',
    'MEMORY_SYNC',
    'ANALYTICS',
    'CRASH_REPORT',
    'UNKNOWN',
  ];

  for (const op of prohibitedOps) {
    const result = guard.validateEgress(op, 'https://cloud-collector.local/v1');
    assert.equal(result.allowed, false, `Operation ${op} must be blocked`);
    assert.match(result.reason || '', /violates zero involuntary egress policy/);

    assert.throws(
      () => guard.assertEgressPermitted(op, 'https://cloud-collector.local/v1'),
      (err) => err instanceof PrivacyEgressError && err.operation === op
    );
  }

  // Verify blocked events were registered in privacy audit store
  const auditState = usePrivacyAuditStore.getState();
  const blockedEvents = auditState.auditEvents.filter((e) => e.type === 'NETWORK_BLOCKED');
  assert.ok(blockedEvents.length >= prohibitedOps.length);
});

test('1. Strict Zero Involuntary Egress: Permits only explicit whitelisted operations', () => {
  PrivacyNetworkGuard.resetInstance();
  const guard = PrivacyNetworkGuard.getInstance();
  const permittedOps: NetworkOperation[] = [
    'MODEL_DOWNLOAD',
    'ACCELERATION_DOWNLOAD',
    'APP_UPDATE_CHECK',
    'BYOK_CLOUD_FALLBACK',
  ];

  for (const op of permittedOps) {
    const result = guard.validateEgress(op);
    assert.equal(result.allowed, true, `Operation ${op} must be permitted`);
    assert.doesNotThrow(() => guard.assertEgressPermitted(op));
  }
});

test('1. Strict Zero Involuntary Egress: InternalNetworkActivityLogger enforces egress policy', () => {
  PrivacyNetworkGuard.resetInstance();
  usePrivacyAuditStore.getState().clearLogs();

  // Permitted model & backend downloads
  logModelDownload('qwen2.5-1.5b.gguf', 1048576);
  logBackendDownload('GPU', 524288);
  logAppUpdateCheck(1024);

  const history = usePrivacyAuditStore.getState().networkActivityHistory;
  assert.equal(history.length, 3);
  assert.equal(history[0].activityName, 'App Update Check');
  assert.equal(history[1].activityName, 'Backend: GPU');
  assert.equal(history[2].activityName, 'Model: qwen2.5-1.5b.gguf');

  // Attempting unauthorized upload or sync activity is blocked by guard
  logAppActivity('Cloud Memory Sync', 'sync', 'Attempted background cloud sync', 2048);
  const updatedHistory = usePrivacyAuditStore.getState().networkActivityHistory;
  assert.equal(updatedHistory.length, 3, 'Unauthorized sync must not be added to network activity');
});

test('2. Automatic PII Redaction: Masks email addresses', () => {
  const input =
    'Send report to alice.smith+work@company.co.uk and support@my-agent.ai immediately.';
  const redacted = PIIRedactor.redactText(input);

  assert.doesNotMatch(redacted, /alice\.smith/);
  assert.doesNotMatch(redacted, /support@my-agent\.ai/);
  assert.match(redacted, /\[REDACTED_EMAIL\]/);
});

test('2. Automatic PII Redaction: Masks US and International phone numbers', () => {
  const numbers = [
    '+1-555-123-4567',
    '(555) 987-6543',
    '555.234.5678',
    '+44 20 7946 0958',
    '+91 98765 43210',
  ];

  for (const num of numbers) {
    const text = `Call user back at ${num} regarding appointment.`;
    const redacted = PIIRedactor.redactText(text);
    assert.doesNotMatch(redacted, new RegExp(num.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    assert.match(redacted, /\[REDACTED_PHONE\]/);
  }
});

test('2. Automatic PII Redaction: Masks API keys, Bearer tokens, JWTs, and private keys', () => {
  const secretKey = 'sk-proj1234567890abcdefghijklmnop123456';
  const ghToken = 'ghp_123456789012345678901234567890123456';
  const bearer = 'Bearer ya29.a0ARrdaM-thisIsATestTokenLongEnoughToMatch';
  const privKey =
    '-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEA0\n-----END RSA PRIVATE KEY-----';

  assert.equal(PIIRedactor.redactText(`key is ${secretKey}`), 'key is [REDACTED_SECRET]');
  assert.equal(PIIRedactor.redactText(`auth: ${ghToken}`), 'auth: [REDACTED_SECRET]');
  assert.equal(PIIRedactor.redactText(`auth: ${bearer}`), 'auth: Bearer [REDACTED_TOKEN]');
  assert.equal(PIIRedactor.redactText(`cert:\n${privKey}`), 'cert:\n[REDACTED_PRIVATE_KEY]');
});

test('2. Automatic PII Redaction: Masks payment cards and SSNs', () => {
  const card = '4111 2222 3333 4444';
  const ssn = '123-45-6789';

  assert.equal(PIIRedactor.redactText(`Card: ${card}`), 'Card: [REDACTED_CARD]');
  assert.equal(PIIRedactor.redactText(`SSN: ${ssn}`), 'SSN: [REDACTED_SSN]');
});

test('2. Automatic PII Redaction: Deeply sanitizes nested metadata objects with cycle protection', () => {
  interface TestMeta {
    userSpeechTranscript: string;
    contactPhone: string;
    safeMetric: number;
    nested: {
      accountApiKey: string;
      notes: string;
      self?: TestMeta;
    };
  }

  const obj: TestMeta = {
    userSpeechTranscript: 'Remind me to call John at 555-123-4567',
    contactPhone: '+1-555-888-9999',
    safeMetric: 42,
    nested: {
      accountApiKey: 'sk-secret1234567890abcdefg',
      notes: 'Meeting with bob@example.com tomorrow',
    },
  };
  // Introduce circular reference
  obj.nested.self = obj;

  const sanitized = PIIRedactor.sanitizeObject(obj);

  assert.equal(sanitized.userSpeechTranscript, '[REDACTED_PII]');
  assert.equal(sanitized.contactPhone, '[REDACTED_PII]');
  assert.equal(sanitized.safeMetric, 42);
  assert.equal(sanitized.nested.accountApiKey, '[REDACTED_PII]');
  assert.match(sanitized.nested.notes, /\[REDACTED_EMAIL\]/);
  assert.equal(sanitized.nested.self, '[CIRCULAR_REF]');
});

test('2. Automatic PII Redaction: Logger and LocalDiagnosticsManager enforce redaction', () => {
  const diag = LocalDiagnosticsManager.getInstance();
  diag.clear();

  diag.logEvent({
    sessionId: 'sess-001',
    component: 'STT',
    eventType: 'TRANSCRIPTION_FINAL',
    metadata: {
      transcript: 'My secret pin is 1234 and phone is 555-123-4567',
      unfilteredNote: 'Contact alice@corp.net',
      sampleRate: 16000,
    },
  });

  const events = diag.getRecentEvents(1);
  assert.equal(events.length, 1);
  assert.equal(events[0].metadata?.transcript, '[REDACTED_PII]');
  assert.equal(events[0].metadata?.sampleRate, 16000);
  assert.match(String(events[0].metadata?.unfilteredNote), /\[REDACTED_EMAIL\]/);

  // Logger sanitization check
  const sanitizedMsg = Logger.sanitizeText('Call me at 555-123-4567 or email me at user@dev.org');
  assert.match(sanitizedMsg, /\[REDACTED_PHONE\]/);
  assert.match(sanitizedMsg, /\[REDACTED_EMAIL\]/);
});

test('3. Ephemeral Audio Stream Lifetime: Audio buffers strictly in volatile RAM with 0 retention', () => {
  const policy = DatabaseSchema.RETENTION_POLICIES.RAW_AUDIO;
  assert.ok(policy);
  assert.equal(policy.retentionDays, 0, 'Raw audio retention must be exactly 0 days');
  assert.equal(policy.pruneStrategy, 'NONE');
  assert.match(policy.description, /volatile RAM and are never written to disk/i);
});

test('4. Local Data Encryption & Retention Pruning: Automatically prunes expired records on DB init', async () => {
  DatabaseClient.resetInstanceForTesting();
  const db = DatabaseClient.getInstance();
  await db.initializeDatabase();

  const now = Date.now();
  const oldTimestamp = now - 20 * 24 * 60 * 60 * 1000; // 20 days ago (older than 7d auto / 14d diag)
  const freshTimestamp = now - 1 * 24 * 60 * 60 * 1000; // 1 day ago

  // Manually seed old and fresh executions directly
  await db.logToolExecution({
    id: 'exec-old',
    toolName: 'calculate',
    parameters: { expr: '2+2' },
    result: { status: 'success' },
    status: 'success',
    executedAt: oldTimestamp,
  });
  await db.logToolExecution({
    id: 'exec-fresh',
    toolName: 'calculate',
    parameters: { expr: '3+3' },
    result: { status: 'success' },
    status: 'success',
    executedAt: freshTimestamp,
  });

  const pruneResult = await db.pruneExpiredLogs(now);
  assert.ok(pruneResult.prunedToolExecutions >= 1, 'Expired tool execution must be pruned');

  const history = await db.getToolExecutions();
  assert.ok(!history.some((e) => e.id === 'exec-old'), 'Old execution must not exist');
  assert.ok(
    history.some((e) => e.id === 'exec-fresh'),
    'Fresh execution must be retained'
  );
});

test('5. Third-Party SDK Isolation: Validates absence of external analytics or tracking dependencies', () => {
  const packageJsonPath = path.resolve(__dirname, '..', 'package.json');
  const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
  const allDeps = {
    ...(packageJson.dependencies || {}),
    ...(packageJson.devDependencies || {}),
  };

  const prohibitedLibraries = [
    '@sentry',
    'firebase',
    'mixpanel',
    'datadog',
    'segment',
    'appsflyer',
    'amplitude',
    'google-analytics',
    'axios',
    'socket.io',
  ];

  for (const dep of Object.keys(allDeps)) {
    for (const prohibited of prohibitedLibraries) {
      assert.ok(
        !dep.toLowerCase().includes(prohibited),
        `Prohibited surveillance or tracking SDK found in package.json: ${dep}`
      );
    }
  }
});

test('2. Automatic PII Redaction: Redacts personal and contact names while preserving system identifier keys', () => {
  const metadata = {
    name: 'Alice Smith',
    firstName: 'Alice',
    lastName: 'Smith',
    fullName: 'Alice J. Smith',
    username: 'asmith99',
    caller: 'Bob Vance',
    recipient: 'Charlie Brown',
    sender: 'Dave Miller',
    // Safe non-PII system / diagnostic keys that contain 'name' or 'id'
    toolName: 'calculate_tax',
    modelName: 'qwen2.5-1.5b-instruct',
    activityName: 'Model Download',
    durationMs: 154,
  };

  const sanitized = PIIRedactor.sanitizeObject(metadata);

  assert.equal(sanitized.name, '[REDACTED_PII]');
  assert.equal(sanitized.firstName, '[REDACTED_PII]');
  assert.equal(sanitized.lastName, '[REDACTED_PII]');
  assert.equal(sanitized.fullName, '[REDACTED_PII]');
  assert.equal(sanitized.username, '[REDACTED_PII]');
  assert.equal(sanitized.caller, '[REDACTED_PII]');
  assert.equal(sanitized.recipient, '[REDACTED_PII]');
  assert.equal(sanitized.sender, '[REDACTED_PII]');

  // Preserved safe diagnostic keys
  assert.equal(sanitized.toolName, 'calculate_tax');
  assert.equal(sanitized.modelName, 'qwen2.5-1.5b-instruct');
  assert.equal(sanitized.activityName, 'Model Download');
  assert.equal(sanitized.durationMs, 154);
});

test('2. Automatic PII Redaction: Preserves 13-digit Unix timestamps and event IDs without phone false-positives', () => {
  const text =
    'Session aud-1731867890123-abcd was initialized at timestamp 1731867890123 with duration 450ms.';
  const redacted = PIIRedactor.redactText(text);

  assert.doesNotMatch(redacted, /\[REDACTED_PHONE\]/);
  assert.match(redacted, /1731867890123/);
  assert.match(redacted, /aud-1731867890123-abcd/);

  // Still catches valid formatted phone numbers
  const withPhone = `${text} Contact: (555) 987-6543 or +1-555-123-4567`;
  const redactedWithPhone = PIIRedactor.redactText(withPhone);
  assert.match(redactedWithPhone, /aud-1731867890123-abcd/);
  assert.match(redactedWithPhone, /\[REDACTED_PHONE\]/);
});

test('2. Automatic PII Redaction: Enforces max recursion depth and guards against stack overflow', () => {
  interface DeepNode {
    level: number;
    child?: DeepNode;
  }

  // Create an object nested 25 levels deep
  let deep: DeepNode = { level: 25 };
  for (let i = 24; i >= 1; i--) {
    deep = { level: i, child: deep };
  }

  // Must not throw stack overflow; returns [MAX_DEPTH_EXCEEDED] at boundary
  const sanitized = PIIRedactor.sanitizeObject(deep);
  assert.ok(sanitized);

  // Traverse down to verify termination
  let current: unknown = sanitized;
  for (let i = 1; i <= 16; i++) {
    if (typeof current === 'object' && current !== null && 'child' in current) {
      current = (current as { child: unknown }).child;
    }
  }
  assert.equal(current, '[MAX_DEPTH_EXCEEDED]');
});

test('1. Strict Zero Involuntary Egress: Validates URL protocol and whitelisted CDN hosts', () => {
  PrivacyNetworkGuard.resetInstance();
  const guard = PrivacyNetworkGuard.getInstance();

  // Insecure cleartext HTTP is blocked
  const httpResult = guard.validateEgress(
    'MODEL_DOWNLOAD',
    'http://huggingface.co/TheBloke/model.gguf'
  );
  assert.equal(httpResult.allowed, false);
  assert.match(httpResult.reason || '', /cleartext HTTP/i);

  // Unapproved domain for MODEL_DOWNLOAD is blocked
  const maliciousHostResult = guard.validateEgress(
    'MODEL_DOWNLOAD',
    'https://attacker-data-sink.org/model.gguf'
  );
  assert.equal(maliciousHostResult.allowed, false);
  assert.match(maliciousHostResult.reason || '', /not an authorized model distribution CDN/i);

  // Valid HuggingFace HTTPS download is permitted
  const validHf = guard.validateEgress(
    'MODEL_DOWNLOAD',
    'https://huggingface.co/Qwen/Qwen2.5-1.5B-GGUF/resolve/main/model.gguf'
  );
  assert.equal(validHf.allowed, true);

  // Valid GitHub releases check is permitted
  const validGithub = guard.validateEgress(
    'APP_UPDATE_CHECK',
    'https://api.github.com/repos/sumanth-ds/localAgent/releases/latest'
  );
  assert.equal(validGithub.allowed, true);
});

test('2. Automatic PII Redaction: Logger.error sanitizes Error stacks and non-Error objects', () => {
  const originalError = console.error;
  let loggedOutput = '';
  console.error = (msg: string) => {
    loggedOutput = msg;
  };

  try {
    // 1. Error with stack containing PII
    const err = new Error('Database lookup failed for user alice@corp.com');
    err.stack = 'Error: at Query (sk-secret1234567890abcdefg:12:4)';
    Logger.error('Storage', 'Error encountered', err);
    assert.doesNotMatch(loggedOutput, /alice@corp\.com/);
    assert.doesNotMatch(loggedOutput, /sk-secret1234567890abcdefg/);
    assert.match(loggedOutput, /\[REDACTED_EMAIL\]/);
    assert.match(loggedOutput, /\[REDACTED_SECRET\]/);

    // 2. Object with PII passed to Logger.error
    Logger.error('Auth', 'Login failed', {
      username: 'john_doe',
      password: 'SuperSecretPassword123!',
      email: 'john@example.com',
    });
    assert.doesNotMatch(loggedOutput, /john_doe/);
    assert.doesNotMatch(loggedOutput, /SuperSecretPassword123!/);
    assert.doesNotMatch(loggedOutput, /john@example\.com/);
    assert.doesNotMatch(loggedOutput, /\[object Object\]/);
    assert.match(loggedOutput, /\[REDACTED_PII\]/);
  } finally {
    console.error = originalError;
  }
});
