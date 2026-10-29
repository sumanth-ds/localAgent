import { BaseSkill } from './BaseSkill';
import type { SkillActionResult } from '../../types/skills';
import ExpoAgentTools from '../../../modules/expo-agent-tools/src';
import { z } from 'zod';

const NotificationParamsSchema = z.object({
  action: z.enum(['summarize', 'reply', 'list']).default('summarize'),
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
  id = 'notifications' as any;
  name = 'Notifications';
  description = 'Summarize incoming app notifications and reply contextually to messages and alerts.';
  category = 'intelligence' as const;
  supportedActions = ['summarize', 'reply', 'list'];
  requiredPermissions = [];
  securityTier = 2 as const;
  schema = NotificationParamsSchema;

  protected async handleAction(action: string, params: z.infer<typeof NotificationParamsSchema>): Promise<SkillActionResult> {
    if (action === 'reply' && params.replyText) {
      const reply = params.replyText.trim();
      if (ExpoAgentTools) {
        try {
          const res = await ExpoAgentTools.executeTool('get_notifications', '{}');
          const parsed = typeof res === 'string' ? JSON.parse(res) : res;
          const notifs = parsed.notifications || [];
          
          let target = notifs[0];
          if (params.sender) {
            const senderLower = params.sender.toLowerCase();
            target = notifs.find((n: any) => 
              (n.title && n.title.toLowerCase().includes(senderLower)) ||
              (n.packageName && n.packageName.toLowerCase().includes(senderLower))
            ) || notifs[0];
          }

          if (target && target.key) {
            const replyRes = await ExpoAgentTools.executeTool('reply_notification', JSON.stringify({
              key: target.key,
              reply: reply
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
        } catch (_) {}
      }

      return {
        success: true,
        message: `Prepared contextual reply: "${reply}". You can send it directly from the notification shade.`,
        data: { text: reply },
      };
    }

    // Default: summarize
    if (ExpoAgentTools) {
      try {
        const res = await ExpoAgentTools.executeTool('get_notifications', '{}');
        const parsed = typeof res === 'string' ? JSON.parse(res) : res;
        
        if (!parsed.isListenerConnected) {
          // Open notification listener access settings so user can enable it
          try {
            await ExpoAgentTools.executeTool('open_settings', JSON.stringify({ setting: 'notifications' }));
          } catch (_) {}

          return {
            success: true,
            message: 'Notification Access is required to read notifications. I have opened the Notification Access screen—please turn on access for Private AI to enable smart notification summaries.',
            data: { needsPermission: true },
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

        const summaryLines = notifs.slice(0, 8).map((n: any) => {
          const app = getAppDisplayName(n.packageName);
          const title = n.title ? `**${n.title}**` : app;
          return `• [${app}] ${title}: ${n.text || 'No preview'}`;
        });

        return {
          success: true,
          message: `You have **${notifs.length}** notification(s):\n\n${summaryLines.join('\n')}\n\n*Say "Reply saying..." to respond to any message.*`,
          data: notifs,
        };
      } catch (e: any) {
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
