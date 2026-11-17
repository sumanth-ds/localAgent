import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

const DOWNLOAD_CHANNEL_ID = 'local-download-channel';

/**
 * Triggers a mobile device notification when a download finishes.
 */
export async function sendDownloadCompleteNotification(
  title: string,
  body: string
): Promise<void> {
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(DOWNLOAD_CHANNEL_ID, {
        name: 'Download Notifications',
        importance: Notifications.AndroidImportance.HIGH,
        sound: 'default',
        vibrationPattern: [0, 250, 250, 250],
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
        sound: 'default',
        priority: Notifications.AndroidNotificationPriority.HIGH,
      },
      trigger: {
        channelId: DOWNLOAD_CHANNEL_ID,
      } as unknown as Notifications.NotificationTriggerInput,
    });
    console.log('[DownloadNotificationService] Notification delivered:', title);
  } catch (error) {
    console.warn('[DownloadNotificationService] Failed to send notification:', error);
  }
}
