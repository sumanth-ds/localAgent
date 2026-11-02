import type { DeviceActionPayload, ActionRiskLevel } from '../../types/deviceAutomation';

export class ActionRiskEvaluator {
  private static HIGH_RISK_ACTIONS = new Set<string>([
    'FORCE_STOP_APP',
    'CLEAR_DATA',
    'SEND_SMS',
    'MAKE_CALL',
    'DELETE_FILE',
    'GRANT_PERMISSION',
    'CHECKOUT',
    'PAYMENT',
  ]);

  private static MEDIUM_RISK_ACTIONS = new Set<string>([
    'UI_TYPE',
    'SHARE',
    'OPEN_PERMISSION_SETTINGS',
    'OPEN_APP_SETTINGS',
  ]);

  public static evaluateRisk(actionPayload: DeviceActionPayload): ActionRiskLevel {
    const act = actionPayload.action.toUpperCase();

    if (this.HIGH_RISK_ACTIONS.has(act)) {
      return 'HIGH';
    }

    if (this.MEDIUM_RISK_ACTIONS.has(act)) {
      return 'MEDIUM';
    }

    return 'LOW';
  }

  public static validateAndSanitize(rawAction: any): DeviceActionPayload | null {
    if (!rawAction || typeof rawAction !== 'object') {
      return null;
    }

    const action = String(rawAction.action || '').trim().toUpperCase();
    if (!action) return null;

    const allowedActions = [
      'OPEN_APP',
      'LAUNCH_APP',
      'BACK',
      'HOME',
      'RECENTS',
      'SWITCH_APP',
      'OPEN_SETTINGS',
      'OPEN_APP_SETTINGS',
      'OPEN_NOTIFICATION_SETTINGS',
      'OPEN_WIFI_SETTINGS',
      'OPEN_BLUETOOTH_SETTINGS',
      'OPEN_LOCATION_SETTINGS',
      'OPEN_ACCESSIBILITY_SETTINGS',
      'OPEN_PERMISSION_SETTINGS',
      'SHARE',
      'SEARCH_DEVICE_CONTENT',
      'FORCE_STOP_APP',
      'UI_CLICK',
      'UI_LONG_CLICK',
      'UI_TYPE',
      'UI_CLEAR_TEXT',
      'UI_SCROLL',
      'UI_SWIPE',
    ];

    if (!allowedActions.includes(action)) {
      return null;
    }

    const target = rawAction.target ? String(rawAction.target).trim() : undefined;
    const parameters = typeof rawAction.parameters === 'object' && rawAction.parameters !== null ? rawAction.parameters : undefined;

    const payload: DeviceActionPayload = {
      action: action as any,
      target,
      parameters,
      riskLevel: 'LOW',
      confidence: typeof rawAction.confidence === 'number' ? rawAction.confidence : 0.8,
      requiresConfirmation: false,
    };

    payload.riskLevel = this.evaluateRisk(payload);
    if (payload.riskLevel === 'HIGH') {
      payload.requiresConfirmation = true;
      payload.confirmationPrompt = `Are you sure you want to proceed with ${action}${target ? ` on ${target}` : ''}?`;
    }

    return payload;
  }
}
