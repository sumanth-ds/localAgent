import * as Crypto from 'expo-crypto';

export type ConfirmationState = 'ISSUED' | 'CONSUMED' | 'EXPIRED' | 'REVOKED';

export interface ConfirmationChallenge {
  readonly confirmationId: string;
  readonly requestId: string;
  readonly taskId: string;
  readonly actionHash: string;
  readonly nonce: string;
  readonly expiresAt: number;
}

export interface ConfirmationValidationResult {
  valid: boolean;
  state: ConfirmationState | null;
  reason: string;
}

interface NativeConfirmationBridge {
  issueConfirmationChallenge?: (payloadJson: string) => string;
  consumeConfirmationChallenge?: (confirmationId: string, expectedActionHash?: string | null) => string;
  revokeTaskConfirmations?: (taskId: string) => number;
}

function resolveNativeBridge(): NativeConfirmationBridge | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('../../../../modules/expo-agent-tools/src');
    const inst = (mod.default || mod) as NativeConfirmationBridge;
    if (inst?.issueConfirmationChallenge && inst?.consumeConfirmationChallenge) {
      return inst;
    }
    return null;
  } catch {
    return null;
  }
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortValue);
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return Object.keys(record)
      .sort()
      .reduce<Record<string, unknown>>((acc, key) => {
        acc[key] = sortValue(record[key]);
        return acc;
      }, {});
  }
  return value;
}

export function canonicalizeActionPayload(params: {
  app: string;
  packageName?: string;
  operation: string;
  target?: string;
  parameters: Record<string, unknown>;
}): string {
  return JSON.stringify({
    app: params.app.trim().toLowerCase(),
    packageName: (params.packageName ?? '').trim().toLowerCase(),
    operation: params.operation.trim().toUpperCase(),
    target: (params.target ?? '').trim(),
    parameters: sortValue(params.parameters),
  });
}

export async function computeCanonicalActionHash(params: {
  app: string;
  packageName?: string;
  operation: string;
  target?: string;
  parameters: Record<string, unknown>;
}): Promise<string> {
  const canonical = canonicalizeActionPayload(params);
  try {
    return await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, canonical);
  } catch {
    // Node test environment fallback
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const nodeCrypto = require('node:crypto') as {
      createHash: (alg: string) => { update: (d: string, enc: string) => { digest: (enc: string) => string } };
    };
    return nodeCrypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
  }
}

/**
 * Bridge client for the authoritative native ConfirmationAuthority.
 * Never maintains a second authoritative challenge state when native bridge is active;
 * provides a deterministic in-memory authority only for Node unit-test environments.
 */
export class ConfirmationManager {
  private static instance: ConfirmationManager | null = null;
  private localChallenges = new Map<string, ConfirmationChallenge & { state: ConfirmationState }>();

  static getInstance(): ConfirmationManager {
    if (!this.instance) {
      this.instance = new ConfirmationManager();
    }
    return this.instance;
  }

  async issueChallenge(params: {
    requestId: string;
    taskId: string;
    app: string;
    packageName?: string;
    operation: string;
    target?: string;
    parameters: Record<string, unknown>;
    ttlMs?: number;
  }): Promise<ConfirmationChallenge> {
    const nativeBridge = resolveNativeBridge();
    if (nativeBridge?.issueConfirmationChallenge) {
      const raw = nativeBridge.issueConfirmationChallenge(
        JSON.stringify({
          requestId: params.requestId,
          taskId: params.taskId,
          app: params.app,
          packageName: params.packageName ?? '',
          operation: params.operation,
          target: params.target ?? '',
          parametersJson: JSON.stringify(params.parameters),
          ttlMs: params.ttlMs ?? 120_000,
        })
      );
      return JSON.parse(raw) as ConfirmationChallenge;
    }

    let nonceBytes: Uint8Array;
    try {
      nonceBytes = await Crypto.getRandomBytesAsync(16);
    } catch {
      // Node test environment fallback
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const nodeCrypto = require('node:crypto') as { randomBytes: (n: number) => Uint8Array };
      nonceBytes = new Uint8Array(nodeCrypto.randomBytes(16));
    }
    const nonce = Array.from(nonceBytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    const actionHash = await computeCanonicalActionHash(params);
    const challenge: ConfirmationChallenge & { state: ConfirmationState } = {
      confirmationId: `conf_${Date.now()}_${nonce.slice(0, 8)}`,
      requestId: params.requestId,
      taskId: params.taskId,
      actionHash,
      nonce,
      expiresAt: Date.now() + (params.ttlMs ?? 120_000),
      state: 'ISSUED',
    };
    this.localChallenges.set(challenge.confirmationId, challenge);
    return {
      confirmationId: challenge.confirmationId,
      requestId: challenge.requestId,
      taskId: challenge.taskId,
      actionHash: challenge.actionHash,
      nonce: challenge.nonce,
      expiresAt: challenge.expiresAt,
    };
  }

  async consume(
    confirmationId: string,
    expectedActionHash?: string,
    nowMs = Date.now()
  ): Promise<ConfirmationValidationResult> {
    const nativeBridge = resolveNativeBridge();
    if (nativeBridge?.consumeConfirmationChallenge) {
      const raw = nativeBridge.consumeConfirmationChallenge(confirmationId, expectedActionHash ?? null);
      return JSON.parse(raw) as ConfirmationValidationResult;
    }

    const record = this.localChallenges.get(confirmationId);
    if (!record) {
      return {
        valid: false,
        state: null,
        reason: 'Confirmation challenge not found or invalidated after restart.',
      };
    }
    if (record.state === 'REVOKED') {
      return { valid: false, state: 'REVOKED', reason: 'Confirmation challenge was revoked.' };
    }
    if (record.state === 'CONSUMED') {
      return { valid: false, state: 'CONSUMED', reason: 'Confirmation challenge was already consumed.' };
    }
    if (nowMs > record.expiresAt) {
      record.state = 'EXPIRED';
      return { valid: false, state: 'EXPIRED', reason: 'Confirmation challenge expired.' };
    }
    if (expectedActionHash && record.actionHash !== expectedActionHash) {
      record.state = 'REVOKED';
      return { valid: false, state: 'REVOKED', reason: 'Action parameters changed; confirmation invalidated.' };
    }

    record.state = 'CONSUMED';
    return { valid: true, state: 'CONSUMED', reason: 'Confirmation authorized.' };
  }

  revokeForTask(taskId: string): number {
    const nativeBridge = resolveNativeBridge();
    if (nativeBridge?.revokeTaskConfirmations) {
      return nativeBridge.revokeTaskConfirmations(taskId);
    }
    let count = 0;
    for (const record of this.localChallenges.values()) {
      if (record.taskId === taskId && record.state === 'ISSUED') {
        record.state = 'REVOKED';
        count++;
      }
    }
    return count;
  }

  clearForTesting(): void {
    this.localChallenges.clear();
  }
}
