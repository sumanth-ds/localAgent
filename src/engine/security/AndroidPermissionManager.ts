import { PermissionsAndroid, Platform } from 'react-native';

export interface PermissionCheckResult {
  granted: boolean;
  message?: string;
  error?: 'PERMISSION_DENIED' | 'UNSUPPORTED';
}

const PERMISSION_LABELS: Record<string, string> = {
  'android.permission.READ_CONTACTS': 'contacts',
  'android.permission.CALL_PHONE': 'phone',
  'android.permission.SEND_SMS': 'SMS',
  'android.permission.READ_CALENDAR': 'calendar',
  'android.permission.WRITE_CALENDAR': 'calendar',
  'android.permission.RECORD_AUDIO': 'microphone',
  'android.permission.CAMERA': 'camera',
  'android.permission.ACCESS_FINE_LOCATION': 'location',
  'android.permission.ACCESS_COARSE_LOCATION': 'location',
  'android.permission.POST_NOTIFICATIONS': 'notifications',
  'android.permission.BLUETOOTH_CONNECT': 'Bluetooth',
};

const ANDROID_PERMISSIONS = {
  'android.permission.READ_CONTACTS': PermissionsAndroid.PERMISSIONS.READ_CONTACTS,
  'android.permission.CALL_PHONE': PermissionsAndroid.PERMISSIONS.CALL_PHONE,
  'android.permission.SEND_SMS': PermissionsAndroid.PERMISSIONS.SEND_SMS,
  'android.permission.READ_CALENDAR': PermissionsAndroid.PERMISSIONS.READ_CALENDAR,
  'android.permission.WRITE_CALENDAR': PermissionsAndroid.PERMISSIONS.WRITE_CALENDAR,
  'android.permission.RECORD_AUDIO': PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
  'android.permission.CAMERA': PermissionsAndroid.PERMISSIONS.CAMERA,
  'android.permission.ACCESS_FINE_LOCATION': PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
  'android.permission.ACCESS_COARSE_LOCATION': PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
  'android.permission.POST_NOTIFICATIONS': PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
  'android.permission.BLUETOOTH_CONNECT': PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
} as const;

const deniedThisSession = new Set<string>();

export async function ensureAndroidPermissions(
  permissions: readonly string[],
): Promise<PermissionCheckResult> {
  if (permissions.length === 0) return { granted: true };
  if (Platform.OS !== 'android') {
    return {
      granted: false,
      error: 'UNSUPPORTED',
      message: 'This action requires Android permissions that are unavailable on this platform.',
    };
  }

  for (const permission of permissions) {
    const label = PERMISSION_LABELS[permission];
    if (!(permission in ANDROID_PERMISSIONS)) {
      return {
        granted: false,
        error: 'UNSUPPORTED',
        message: 'This action requires a permission that is not supported by the permission manager.',
      };
    }
    const androidPermission = ANDROID_PERMISSIONS[permission as keyof typeof ANDROID_PERMISSIONS];
    if (!label || !androidPermission) {
      return {
        granted: false,
        error: 'UNSUPPORTED',
        message: 'This action requires a permission that is not supported by the permission manager.',
      };
    }

    try {
      if (await PermissionsAndroid.check(androidPermission)) {
        deniedThisSession.delete(permission);
        continue;
      }

      if (deniedThisSession.has(permission)) {
        return {
          granted: false,
          error: 'PERMISSION_DENIED',
          message: `Allow ${label} access in Android Settings, then try again.`,
        };
      }

      const result = await PermissionsAndroid.request(androidPermission, {
        title: `${label} permission`,
        message: `Allow access to ${label} to complete this action.`,
        buttonPositive: 'Allow',
        buttonNegative: 'Not now',
      });
      if (result !== PermissionsAndroid.RESULTS.GRANTED) {
        deniedThisSession.add(permission);
        return {
          granted: false,
          error: 'PERMISSION_DENIED',
          message: `I need ${label} permission to complete this action. Allow it in Android Settings and try again.`,
        };
      }
    } catch (error) {
      console.warn(`[AndroidPermissionManager] Could not check ${permission}:`, error);
      return {
        granted: false,
        error: 'PERMISSION_DENIED',
        message: `I couldn't verify ${label} permission. Check Android Settings and try again.`,
      };
    }
  }

  return { granted: true };
}
