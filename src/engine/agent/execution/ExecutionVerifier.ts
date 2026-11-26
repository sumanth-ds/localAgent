import type { AgentAction } from '../contracts/AgentAction';
import type { ForegroundContext } from '../contracts/ExecutionContext';
import type { ExecutionResult, VerificationEvidenceLevel } from '../contracts/ExecutionResult';

/**
 * Enforces honest verification semantics:
 * Never upgrades an intent launch or app handoff into VERIFIED_COMPLETED
 * without independent evidence.
 */
export class ExecutionVerifier {
  static verify(params: {
    action: AgentAction;
    rawResult: {
      success: boolean;
      message: string;
      evidenceLevel?: VerificationEvidenceLevel;
      verified?: boolean;
      errorCode?: string;
      data?: Record<string, unknown>;
    };
    foregroundContext?: ForegroundContext;
  }): ExecutionResult {
    const { action, rawResult, foregroundContext } = params;

    if (!rawResult.success) {
      return {
        schemaVersion: 1,
        success: false,
        status: rawResult.errorCode === 'CAPABILITY_DENIED' ? 'CAPABILITY_DENIED' : 'FAILED',
        executionMethod: action.executionMethod,
        evidenceLevel: rawResult.evidenceLevel ?? 'ATTEMPTED',
        message: rawResult.message,
        verified: false,
        errorCode: rawResult.errorCode,
        data: rawResult.data,
      };
    }

    // User-mediated handoffs (Gmail compose, WhatsApp handoff, SMS compose) are NEVER
    // reported as completed external sends based on composer launch alone.
    if (
      action.executionMethod === 'USER_MEDIATED_UI' ||
      action.operation === 'OPEN_COMPOSE' ||
      action.operation === 'PREPARE_MESSAGE' ||
      action.operation === 'HANDOFF_TO_WHATSAPP' ||
      action.operation === 'HANDOFF_TO_EMAIL_APP'
    ) {
      return {
        schemaVersion: 1,
        success: true,
        status: 'SUCCESS',
        executionMethod: action.executionMethod,
        evidenceLevel: 'HANDED_OFF',
        message: rawResult.message,
        verified: false,
        data: rawResult.data,
      };
    }

    if (action.executionMethod === 'ANDROID_INTENT' || action.executionMethod === 'DEEPLINK') {
      const packageObserved =
        foregroundContext?.status === 'AVAILABLE' &&
        action.packageName &&
        foregroundContext.packageName.toLowerCase() === action.packageName.toLowerCase();

      const evidenceLevel: VerificationEvidenceLevel =
        rawResult.evidenceLevel ?? (packageObserved || rawResult.verified ? 'VERIFIED_COMPLETED' : 'HANDED_OFF');

      return {
        schemaVersion: 1,
        success: true,
        status: 'SUCCESS',
        executionMethod: action.executionMethod,
        evidenceLevel,
        message: rawResult.message,
        verified: evidenceLevel === 'VERIFIED_COMPLETED',
        data: rawResult.data,
      };
    }

    return {
      schemaVersion: 1,
      success: true,
      status: 'SUCCESS',
      executionMethod: action.executionMethod,
      evidenceLevel: rawResult.evidenceLevel ?? (rawResult.verified ? 'VERIFIED_COMPLETED' : 'ATTEMPTED'),
      message: rawResult.message,
      verified: Boolean(rawResult.verified),
      data: rawResult.data,
    };
  }
}
