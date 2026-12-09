import { SystemAppHandler } from '../../engine/agent/handlers/SystemAppHandler';
import type { AgentAction } from '../../engine/agent/contracts/AgentAction';
import type { ExecutionContext } from '../../engine/agent/contracts/ExecutionContext';
import type { ExecutionResult } from '../../engine/agent/contracts/ExecutionResult';

/**
 * Local system & settings adapter.
 */
export class SettingsAdapter {
  private static handler = new SystemAppHandler();

  static async execute(action: AgentAction, _context: ExecutionContext): Promise<ExecutionResult> {
    const op = action.operation.toUpperCase();
    const mapped =
      op === 'OPEN_SETTINGS'
        ? 'open_settings'
        : op === 'GET_BATTERY'
          ? 'battery'
          : op === 'TORCH'
            ? 'torch'
            : 'open_app';

    const res = await this.handler.handle(mapped, {
      settingName: String(action.parameters.settingName || action.target || 'general'),
      packageName: action.packageName,
      enabled: typeof action.parameters.enabled === 'boolean' ? action.parameters.enabled : undefined,
      appName: action.target,
    } as never);

    return {
      schemaVersion: 1,
      success: res.success,
      status: res.success ? 'SUCCESS' : 'FAILED',
      executionMethod: 'NATIVE_DEVICE_API',
      evidenceLevel: res.success ? 'VERIFIED_COMPLETED' : 'ATTEMPTED',
      message: res.message,
      verified: res.success,
    };
  }
}
