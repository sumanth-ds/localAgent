export type DeviceActionType =
  | 'OPEN_APP'
  | 'LAUNCH_APP'
  | 'BACK'
  | 'HOME'
  | 'RECENTS'
  | 'SWITCH_APP'
  | 'OPEN_SETTINGS'
  | 'OPEN_APP_SETTINGS'
  | 'OPEN_NOTIFICATION_SETTINGS'
  | 'OPEN_WIFI_SETTINGS'
  | 'OPEN_BLUETOOTH_SETTINGS'
  | 'OPEN_LOCATION_SETTINGS'
  | 'OPEN_ACCESSIBILITY_SETTINGS'
  | 'OPEN_PERMISSION_SETTINGS'
  | 'SHARE'
  | 'SEARCH_DEVICE_CONTENT'
  | 'FORCE_STOP_APP'
  | 'UI_CLICK'
  | 'UI_LONG_CLICK'
  | 'UI_TYPE'
  | 'UI_CLEAR_TEXT'
  | 'UI_SCROLL'
  | 'UI_SWIPE';

export type ActionRiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';

export interface DeviceActionPayload {
  action: DeviceActionType;
  target?: string;
  parameters?: Record<string, unknown>;
  riskLevel: ActionRiskLevel;
  confidence: number;
  requiresConfirmation: boolean;
  confirmationPrompt?: string;
}

export interface DeviceActionResult {
  success: boolean;
  action: DeviceActionType;
  target?: string;
  packageName?: string;
  verified?: boolean;
  needsDisambiguation?: boolean;
  candidates?: string[];
  privilegedRequired?: boolean;
  fallbackOpened?: string;
  message: string;
  method?: string;
}

export interface ActiveDeviceContext {
  foregroundPackage?: string;
  foregroundAppLabel?: string;
  lastAction?: DeviceActionType;
  lastTarget?: string;
  recentCandidates?: string[];
  awaitingConfirmationAction?: DeviceActionPayload;
  lastUpdated: number;
}
