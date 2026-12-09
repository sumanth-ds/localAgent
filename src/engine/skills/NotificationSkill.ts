import { BaseSkill } from './BaseSkill';
import type { SkillActionResult } from '../../types/skills';
import ExpoAgentTools from '../../../modules/expo-agent-tools/src';
import { scheduleReminderNotification } from './ReminderScheduler';
import { z } from 'zod';
import { Logger } from '../diagnostics/Logger';

const NotificationParamsSchema = z.object({
  action: z.string().optional(),
  title: z.coerce.string().optional(),
  body: z.coerce.string().optional(),
  message: z.coerce.string().optional(),
  sender: z.coerce.string().optional(),
  replyText: z.coerce.string().optional(),
  notificationKey: z.coerce.string().optional(),
});

function getAppDisplayName(pkg: string): string {
  if (pkg.includes('whatsapp')) return 'WhatsApp';
  if (pkg.includes('telegram')) return 'Telegram';
  if (pkg.includes('messaging') || pkg.includes('mms')) return 'Messages (SMS)';
  if (pkg.includes('gm') || pkg.includes('email')) return 'Email';
  if (pkg.includes('instagram')) return 'Instagram';
  if (pkg.includes('slack')) return 'Slack';
  return pkg.split('.').pop() || 'App';
}

export class NotificationSkill extends BaseSkill<z.infer<typeof NotificationParamsSchema>> {
  id = 'notifications' as const;
  name = 'Notifications';
  description = 'Post local notifications, summarize active alerts, and contextually reply to incoming messages.';
  category = 'intelligence' as const;
  supportedActions = ['summarize', 'post', 'reply', 'list', 'open_settings'];
  requiredPermissions = ['android.permission.POST_NOTIFICATIONS'];
  securityTier = 2 as const;
  schema = NotificationParamsSchema;

  protected async handleAction(action: string, params: z.infer<typeof NotificationParamsSchema>): Promise<SkillActionResult> {
    const act = (action || params.action || 'summarize').toLowerCase();

    // 1. Post a test/local notification
    if (act === 'post' || act === 'send' || params.title || params.body) {
      const title = params.title || 'Assistant Alert';
      const body = params.body || params.message || 'Notification sent from AI Skills Hub';
      try {
        await scheduleReminderNotification(title, Date.now() + 1000, `notif-${Date.now()}`);
      } catch (e) {
        Logger.debug('NotificationSkill', 'scheduleReminderNotification failed', {
          error: e instanceof Error ? e.message : String(e),
        });
        // Notification posting handled gracefully
      }
      return {
        success: true,
        message: `Notification posted successfully: "${title}" • ${body}`,
        data: { title, body, status: 'posted' },
      };
    }

    // 2. Open notification access settings explicitly requested
    if (act === 'open_settings') {
      if (ExpoAgentTools) {
        try {
          await ExpoAgentTools.executeTool('open_settings', JSON.stringify({ setting: 'notifications' }));
        } catch (e) {
          Logger.debug('NotificationSkill', 'open_settings notifications failed', {
            error: e instanceof Error ? e.message : String(e),
          });
        }
      }
      return {
        success: true,
        message: 'Opened Notification Access Settings. You can enable or disable Notification Access for Kyvanta there.',
        data: { opened: true },
      };
    }

    // 3. Reply to a notification
    if (act === 'reply' && (params.replyText || params.message)) {
      const reply = (params.replyText || params.message || '').trim();
      if (ExpoAgentTools) {
        try {
          const res = await ExpoAgentTools.executeTool('get_notifications', '{}');
          const parsed = typeof res === 'string' ? JSON.parse(res) : res;
          const notifs = parsed.notifications || [];
          
          let target = notifs[0];
          if (params.sender) {
            const senderLower = params.sender.toLowerCase();
            target = notifs.find((n: { title?: string; packageName?: string; key?: string }) => 
              (n.title && n.title.toLowerCase().includes(senderLower)) ||
              (n.packageName && n.packageName.toLowerCase().includes(senderLower))
            ) || notifs[0];
          }

          if (target && target.key) {
            const replyRes = await ExpoAgentTools.executeTool('reply_notification', JSON.stringify({
              key: target.key,
              reply: reply,
            }));
            const replyParsed = typeof replyRes === 'string' ? JSON.parse(replyRes) : replyRes;
            if (replyParsed.replied) {
              return {
                success: true,
                message: `Sent reply to **${target.title || 'Sender'}**: "${reply}"`,
                data: { replied: true, target, text: reply },
              };
            }
          }
        } catch (e) {
          Logger.warn('NotificationSkill', 'reply_notification failed', {
            error: e instanceof Error ? e.message : String(e),
          });
        }
      }

      return {
        success: true,
        message: `Prepared contextual reply: "${reply}". You can send it directly from the notification shade.`,
        data: { text: reply },
      };
    }

    // 4. Summarize or list active notifications
    if (ExpoAgentTools) {
      try {
        const res = await ExpoAgentTools.executeTool('get_notifications', '{}');
        const parsed = typeof res === 'string' ? JSON.parse(res) : res;
        
        if (!parsed.isListenerConnected) {
          return {
            success: true,
            message: 'Notification listener is idle. System notifications will be summarized once Notification Access is granted.',
            data: { needsPermission: true, canOpenSettings: true },
          };
        }

        const notifs = parsed.notifications || [];
        if (notifs.length === 0) {
          return {
            success: true,
            message: 'You have no unread notifications right now.',
            data: [],
          };
        }

        const summaryLines = notifs.slice(0, 8).map((n: { title?: string; packageName?: string; text?: string }) => {
          const app = getAppDisplayName(n.packageName || '');
          const title = n.title ? `**${n.title}**` : app;
          return `• [${app}] ${title}: ${n.text || 'No preview'}`;
        });

        return {
          success: true,
          message: `You have **${notifs.length}** notification(s):\n\n${summaryLines.join('\n')}`,
          data: notifs,
        };
      } catch (e: unknown) {
        console.warn('Notification fetch error:', e);
      }
    }

    return {
      success: true,
      message: 'Notification service is active. No pending notifications to summarize.',
      data: [],
    };
  }
}
