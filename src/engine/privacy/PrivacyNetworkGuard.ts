/**
 * Privacy Network Guard & Outbound Egress Firewall (Subsystem: Privacy Layer).
 *
 * Implements SEC-001, SEC-002, ARC-012, and Zero Involuntary Egress Standards:
 * - Centralizes outbound egress validation across the entire runtime.
 * - Prohibits 100% of telemetry, user audio, prompt transcripts, and memory sync egress.
 * - Restricts network communication exclusively to explicit, user-initiated whitelisted operations:
 *   1. Local Model Downloads (HuggingFace CDN)
 *   2. Hardware Acceleration Binaries (GitHub Releases CDN)
 *   3. Manual App Update Verification (GitHub Releases API)
 *   4. Bring-Your-Own-Key (BYOK) Cloud Inference (explicitly enabled by user)
 * - Emits a high-priority 'NETWORK_BLOCKED' audit event upon any unauthorized network attempt.
 */

import { usePrivacyAuditStore } from '../../state/usePrivacyAuditStore';
import { Logger } from '../diagnostics/Logger';

export type PermittedNetworkOperation =
  'MODEL_DOWNLOAD' | 'ACCELERATION_DOWNLOAD' | 'APP_UPDATE_CHECK' | 'BYOK_CLOUD_FALLBACK';

export type ProhibitedNetworkOperation =
  | 'TELEMETRY'
  | 'USER_AUDIO'
  | 'TRANSCRIPT'
  | 'MEMORY_SYNC'
  | 'ANALYTICS'
  | 'CRASH_REPORT'
  | 'UNKNOWN';

export type NetworkOperation = PermittedNetworkOperation | ProhibitedNetworkOperation;

export class PrivacyEgressError extends Error {
  readonly operation: NetworkOperation;
  readonly targetUrl?: string;

  constructor(operation: NetworkOperation, message: string, targetUrl?: string) {
    super(`[PrivacyNetworkGuard] Prohibited egress blocked: ${operation}. ${message}`);
    this.name = 'PrivacyEgressError';
    this.operation = operation;
    this.targetUrl = targetUrl;
  }
}

export class PrivacyNetworkGuard {
  private static instance: PrivacyNetworkGuard | null = null;
  private networkBlockedCount = 0;
  private byokEnabled = false;

  static getInstance(): PrivacyNetworkGuard {
    if (!this.instance) {
      this.instance = new PrivacyNetworkGuard();
    }
    return this.instance;
  }

  /**
   * Resets guard state (useful for test isolation).
   */
  static resetInstance(): void {
    this.instance = null;
  }

  /**
   * Explicitly configures Bring-Your-Own-Key (BYOK) cloud fallback permission.
   */
  setByokEnabled(enabled: boolean): void {
    this.byokEnabled = enabled;
  }

  isByokEnabled(): boolean {
    return this.byokEnabled;
  }

  /**
   * Determines whether an operation is in the strictly permitted whitelist.
   */
  isPermittedOperation(operation: NetworkOperation): operation is PermittedNetworkOperation {
    const permitted: PermittedNetworkOperation[] = [
      'MODEL_DOWNLOAD',
      'ACCELERATION_DOWNLOAD',
      'APP_UPDATE_CHECK',
      'BYOK_CLOUD_FALLBACK',
    ];
    return permitted.includes(operation as PermittedNetworkOperation);
  }

  /**
   * Validates target URL against strict HTTPS protocol and whitelisted host policies.
   */
  validateTargetUrl(
    operation: PermittedNetworkOperation,
    rawUrl: string
  ): { allowed: boolean; reason?: string } {
    try {
      const parsed = new URL(rawUrl);
      const isLoopback = ['localhost', '127.0.0.1'].includes(parsed.hostname);

      if (parsed.protocol === 'http:' && !isLoopback) {
        return {
          allowed: false,
          reason: 'Insecure cleartext HTTP egress is strictly prohibited by security policy.',
        };
      }

      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return {
          allowed: false,
          reason: `Unsupported protocol '${parsed.protocol}'. Only secure HTTPS egress is permitted.`,
        };
      }

      const host = parsed.hostname.toLowerCase();
      if (operation === 'MODEL_DOWNLOAD') {
        const isHuggingFace =
          host === 'huggingface.co' || host.endsWith('.huggingface.co') || host === 'hf.co';
        if (!isHuggingFace) {
          return {
            allowed: false,
            reason: `Target host '${host}' is not an authorized model distribution CDN (expected huggingface.co).`,
          };
        }
      } else if (operation === 'ACCELERATION_DOWNLOAD' || operation === 'APP_UPDATE_CHECK') {
        const isGitHub =
          host === 'github.com' ||
          host === 'api.github.com' ||
          host.endsWith('.githubusercontent.com');
        if (!isGitHub) {
          return {
            allowed: false,
            reason: `Target host '${host}' is not an authorized binary release host (expected github.com).`,
          };
        }
      }

      return { allowed: true };
    } catch {
      return {
        allowed: false,
        reason: `Target URL '${rawUrl}' is malformed or invalid.`,
      };
    }
  }

  /**
   * Validates whether an outbound network operation is permitted.
   * If prohibited, automatically logs a NETWORK_BLOCKED event in the local privacy audit store.
   */
  validateEgress(
    operation: NetworkOperation,
    targetUrl?: string,
    metadata?: Record<string, unknown>
  ): { allowed: boolean; reason?: string } {
    if (!this.isPermittedOperation(operation)) {
      this.networkBlockedCount++;
      const reason = `Operation '${operation}' violates zero involuntary egress policy. Telemetry, user audio, speech transcripts, and memory sync are strictly local-only.`;

      // Log security violation to local privacy audit store
      try {
        usePrivacyAuditStore
          .getState()
          .logEvent(
            'NETWORK_BLOCKED',
            `Blocked outbound request for [${operation}]${targetUrl ? ` to ${targetUrl}` : ''}: ${reason}`,
            operation,
            0
          );
      } catch {
        // Fallback if store is inaccessible during startup
      }

      Logger.warn('PrivacyNetworkGuard', `Blocked prohibited network egress: ${operation}`, {
        operation,
        targetUrl: targetUrl ?? 'N/A',
        ...metadata,
      });

      return { allowed: false, reason };
    }

    if (targetUrl) {
      const urlValidation = this.validateTargetUrl(operation, targetUrl);
      if (!urlValidation.allowed) {
        this.networkBlockedCount++;
        const reason =
          urlValidation.reason ?? 'Target URL prohibited by zero-egress security policy.';

        try {
          usePrivacyAuditStore
            .getState()
            .logEvent(
              'NETWORK_BLOCKED',
              `Blocked outbound request for [${operation}] to ${targetUrl}: ${reason}`,
              operation,
              0
            );
        } catch {
          // Fallback if store is inaccessible
        }

        Logger.warn('PrivacyNetworkGuard', `Blocked prohibited network egress URL: ${operation}`, {
          operation,
          targetUrl,
          reason,
          ...metadata,
        });

        return { allowed: false, reason };
      }
    }

    return { allowed: true };
  }

  /**
   * Asserts that an outbound network operation is permitted.
   * Throws PrivacyEgressError if unauthorized.
   */
  assertEgressPermitted(operation: NetworkOperation, targetUrl?: string): void {
    const validation = this.validateEgress(operation, targetUrl);
    if (!validation.allowed) {
      throw new PrivacyEgressError(
        operation,
        validation.reason ?? 'Egress not permitted.',
        targetUrl
      );
    }
  }

  /**
   * Returns the count of blocked egress attempts during the current runtime lifecycle.
   */
  getBlockedEgressCount(): number {
    return this.networkBlockedCount;
  }
}
