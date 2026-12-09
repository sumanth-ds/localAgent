import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { AudioFeedbackManager } from '../engine/voice/AudioFeedbackManager';

export const DOWNLOAD_CHANNEL_AUDIBLE_ID = 'local-download-channel-audible-v2';
export const DOWNLOAD_CHANNEL_SILENT_ID = 'local-download-channel-silent-v2';

export function selectDownloadNotificationChannel(playSound: boolean): {
  channelId: string;
  sound: 'default' | null;
  importance: Notifications.AndroidImportance;
} {
  if (playSound) {
    return {
      channelId: DOWNLOAD_CHANNEL_AUDIBLE_ID,
      sound: 'default',
      importance: Notifications.AndroidImportance.HIGH,
    };
  }
  return {
    channelId: DOWNLOAD_CHANNEL_SILENT_ID,
    sound: null,
    importance: Notifications.AndroidImportance.DEFAULT,
  };
}

/**
 * Triggers a mobile device notification when a download finishes, routing through
 * separate audible/silent Android notification channels (since channel sound is immutable).
 */
export async function sendDownloadCompleteNotification(
  title: string,
  body: string
): Promise<void> {
  try {
    const playSound = AudioFeedbackManager.getInstance().shouldPlayGeneralNotification();
    const channelConfig = selectDownloadNotificationChannel(playSound);

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(channelConfig.channelId, {
        name: playSound ? 'Download Notifications' : 'Download Notifications (Silent)',
        importance: channelConfig.importance,
        sound: channelConfig.sound,
        vibrationPattern: playSound ? [0, 250, 250, 250] : undefined,
        enableLights: true,
      });
    }

    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== 'granted') {
      console.log('[DownloadNotificationService] Notification permission not granted');
      return;
    }

    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        sound: channelConfig.sound ?? undefined,
        priority: playSound
          ? Notifications.AndroidNotificationPriority.HIGH
          : Notifications.AndroidNotificationPriority.DEFAULT,
      },
      trigger: {
        channelId: channelConfig.channelId,
      } as unknown as Notifications.NotificationTriggerInput,
    });
    console.log('[DownloadNotificationService] Notification delivered:', title);
  } catch (error) {
    console.warn('[DownloadNotificationService] Failed to send notification:', error);
  }
}
