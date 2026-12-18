import { useSettingsStore } from '../../state/useSettingsStore';
import type {
  AppTarget,
  AgentActionPayload,
  RiskLevel,
  AgentContextMemory,
} from '../../types/agentControl';
import { BaseAppHandler, type HandlerResult } from './handlers/BaseAppHandler';
import { YouTubeHandler } from './handlers/YouTubeHandler';
import { MusicHandler } from './handlers/MusicHandler';
import { GoogleHandler } from './handlers/GoogleHandler';
import { WhatsAppHandler } from './handlers/WhatsAppHandler';
import { TelegramHandler } from './handlers/TelegramHandler';
import { BrowserHandler } from './handlers/BrowserHandler';
import { MapsHandler } from './handlers/MapsHandler';
import { PhoneHandler } from './handlers/PhoneHandler';
import { SMSHandler } from './handlers/SMSHandler';
import { SystemAppHandler } from './handlers/SystemAppHandler';
import { DialogueIntentClassifier } from './DialogueIntentClassifier';
import { shouldRequireActionConfirmation } from '../security/ConfirmationPolicy';

export class IntentRouter {
  private static instance: IntentRouter;
  private handlers: Map<AppTarget, BaseAppHandler> = new Map();
  private contextMemory: AgentContextMemory = {
    lastUpdated: Date.now(),
  };

  private constructor() {
    this.registerHandler(new YouTubeHandler());
    this.registerHandler(new MusicHandler());
    this.registerHandler(new GoogleHandler());
    this.registerHandler(new WhatsAppHandler());
    this.registerHandler(new TelegramHandler());
    this.registerHandler(new BrowserHandler());
    this.registerHandler(new MapsHandler());
    this.registerHandler(new PhoneHandler());
    this.registerHandler(new SMSHandler());
    this.registerHandler(new SystemAppHandler());
  }

  public static getInstance(): IntentRouter {
    if (!IntentRouter.instance) {
      IntentRouter.instance = new IntentRouter();
    }
    return IntentRouter.instance;
  }

  public registerHandler(handler: BaseAppHandler) {
    this.handlers.set(handler.app, handler);
  }

  public getContext(): AgentContextMemory {
    return { ...this.contextMemory };
  }

  public updateContext(partial: Partial<AgentContextMemory>) {
    this.contextMemory = {
      ...this.contextMemory,
      ...partial,
      lastUpdated: Date.now(),
    };
  }

  /**
   * Recognizes app control intents from natural language utterance.
   * Returns structured AgentActionPayload or null if utterance is not an app control intent.
   */
  public parseIntent(utterance: string): {
    actionPayload?: AgentActionPayload;
    clarificationQuestion?: string;
  } | null {
    const raw = utterance.trim();
    // Strip "hey agent" prefix if present and trailing punctuation
    const cleaned = raw
      .replace(/^(hey agent|ok agent|hello agent|agent)[,:\s]*/i, '')
      .replace(/[.?!,;:]+$/, '')
      .trim();
    const lower = cleaned.toLowerCase();

    // A skill or app name in an informational question is not authorization
    // to execute an action (e.g. “What can WhatsApp do?”).
    if (DialogueIntentClassifier.isInformationRequest(cleaned) && !DialogueIntentClassifier.isDirectActionRequest(cleaned)) {
      return null;
    }

    // ─── Direct UI Navigation Commands ──────────────────────────────────────
    if (lower === 'scroll down' || lower === 'swipe down') {
      return {
        actionPayload: this.createPayload(
          'system',
          'scroll',
          'System · Scroll Down',
          'Scrolled down',
          { direction: 'down' },
          'low'
        ),
      };
    }
    if (lower === 'scroll up' || lower === 'swipe up') {
      return {
        actionPayload: this.createPayload(
          'system',
          'scroll',
          'System · Scroll Up',
          'Scrolled up',
          { direction: 'up' },
          'low'
        ),
      };
    }
    if (lower === 'go back' || lower === 'back' || lower === 'take me back') {
      return {
        actionPayload: this.createPayload(
          'system',
          'back',
          'System · Go Back',
          'Navigating back',
          {},
          'low'
        ),
      };
    }
    if (lower === 'stop' || lower === 'cancel') {
      return {
        actionPayload: this.createPayload(
          'system',
          'stop',
          'System · Stop',
          'Stopped',
          {},
          'low'
        ),
      };
    }

    // ─── Contextual Follow-up ───────────────────────────────────────────────
    if (this.contextMemory.previousApp) {
      if (lower === 'try again' || lower === 'retry') {
        const act = this.contextMemory.previousAction || 'open';
        return {
          actionPayload: this.createPayload(
            this.contextMemory.previousApp,
            act,
            `${this.contextMemory.previousApp} · Retry`,
            this.contextMemory.previousQuery ? `"${this.contextMemory.previousQuery}"` : undefined,
            {
              query: this.contextMemory.previousQuery,
              songOrArtist: this.contextMemory.previousQuery,
              contact: this.contextMemory.previousContact,
              phone: this.contextMemory.previousPhone,
            },
            'low'
          ),
        };
      }

      if (lower === 'continue' || lower === 'resume') {
        return {
          actionPayload: this.createPayload(
            this.contextMemory.previousApp,
            'continue',
            `${this.contextMemory.previousApp} · Continue`,
            undefined,
            { query: this.contextMemory.previousQuery },
            'low'
          ),
        };
      }

      const ordinalFollowUp = lower.match(
        /^(?:play|open|select|choose|watch)?\s*(?:the\s+)?(first|1st|second|2nd|third|3rd|fourth|4th|this|previous|last)\s*(?:one|video|result|song|item|track)?$/i
      ) || (lower === 'play it' || lower === 'open it' || lower === 'open the previous result' ? ['play it', lower.includes('previous') ? 'previous' : 'this'] : null);

      if (ordinalFollowUp) {
        const word = (ordinalFollowUp[1] || 'first').toLowerCase();
        let index = 0;
        let ordinal = 'first';
        if (word === 'second' || word === '2nd') {
          index = 1;
          ordinal = 'second';
        } else if (word === 'third' || word === '3rd') {
          index = 2;
          ordinal = 'third';
        } else if (word === 'fourth' || word === '4th') {
          index = 3;
          ordinal = 'fourth';
        } else if (word === 'previous' || word === 'last') {
          index = this.contextMemory.previousOrdinalIndex !== undefined ? Math.max(0, this.contextMemory.previousOrdinalIndex - 1) : 0;
          ordinal = 'previous';
        }

        const app = this.contextMemory.previousApp;
        const query = this.contextMemory.previousQuery;
        const displayOrdinal = ordinal.charAt(0).toUpperCase() + ordinal.slice(1);

        return {
          actionPayload: this.createPayload(
            app,
            'play',
            `${app.charAt(0).toUpperCase() + app.slice(1)} · Play ${displayOrdinal}`,
            query ? `"${query}"` : undefined,
            { query, index, ordinal },
            'low'
          ),
        };
      }
    }

    // ─── Ambiguity Checks ───────────────────────────────────────────────────
    if (lower === 'play music' || lower === 'play some music') {
      return {
        clarificationQuestion: 'What would you like to listen to?',
      };
    }
    if (/^(message|send message to|text)\s+([a-z0-9.\s'-]+)$/i.test(lower) && !lower.includes('whatsapp') && !lower.includes('telegram') && !lower.includes('sms') && !/\b(?:saying|that|with\s+message)\b|[:,-]/i.test(lower)) {
      const match = cleaned.match(/^(?:message|send message to|text)\s+([a-z0-9.\s'-]+)$/i);
      const contact = match ? match[1].replace(/^(?:to|my)\s+/i, '').trim() : 'contact';
      return {
        clarificationQuestion: `Would you like to message ${contact} on WhatsApp or Telegram?`,
      };
    }
    if (lower === 'open google') {
      return {
        clarificationQuestion: 'Do you want Google Search or Chrome browser?',
      };
    }

    // ─── 1. YouTube ────────────────────────────────────────────────────────
    if (lower.includes('youtube')) {
      const isPureOpen = /^(?:open|launch|start)\s+youtube$/i.test(lower.trim());
      if (isPureOpen) {
        return {
          actionPayload: this.createPayload('youtube', 'open', 'YouTube · Open', undefined, {}, 'low'),
        };
      }
      // "search youtube for React tutorials" or "open youtube and play Coldplay"
      const queryMatch = cleaned.match(
        /(?:search\s+youtube\s+(?:for\s+)?|play\s+(.*?)\s+(?:on|in)\s+youtube|youtube\s+(?:and\s+)?(?:play|search(?:\s+for)?)\s+(.*)|youtube\s+(?:for\s+)?(.*))/i
      );
      let query = '';
      if (queryMatch) {
        query = (queryMatch[1] || queryMatch[2] || queryMatch[3] || '').trim();
      }
      if (!query) {
        query = cleaned.replace(/.*(?:youtube)\s*(?:and\s*)?(?:play|search|for)?\s*/i, '').trim();
      }

      const action = lower.includes('play') ? 'search_and_play' : 'search';
      const title = action === 'search_and_play' ? 'YouTube · Search & Play' : 'YouTube · Search';

      return {
        actionPayload: this.createPayload(
          'youtube',
          action,
          title,
          query ? `"${query}"` : undefined,
          { query, instruction: cleaned } as Record<string, unknown>,
          'low'
        ),
      };
    }

    // ─── 2. Music ──────────────────────────────────────────────────────────
    if (lower.startsWith('play ') && !lower.includes('task') && !lower.includes('note')) {
      const query = cleaned.replace(/^play\s+(?:some\s+)?/i, '').replace(/\s+(?:on|in)\s+(?:music|spotify|player)$/i, '').trim();
      return {
        actionPayload: this.createPayload(
          'music',
          'play',
          'Music · Play',
          query ? `"${query}"` : undefined,
          { songOrArtist: query },
          'low'
        ),
      };
    }

    // ─── 3. Google Search ──────────────────────────────────────────────────
    if (
      (lower.includes('google') &&
        !lower.includes('google maps') &&
        !lower.includes('google chrome') &&
        !lower.includes('google play')) ||
      lower.startsWith('search web for ') ||
      lower.startsWith('search for ')
    ) {
      if (lower === 'open google search') {
        return {
          actionPayload: this.createPayload('google', 'open', 'Google · Open', undefined, {}, 'low'),
        };
      }
      const query = cleaned
        .replace(/.*(?:search\s+google\s+(?:for\s+)?|search\s+web\s+(?:for\s+)?|search\s+for\s+|google\s+(?:search\s+)?(?:for\s+)?)/i, '')
        .replace(/^for\s+/i, '')
        .replace(/[.?!,;:]+$/, '')
        .trim();
      return {
        actionPayload: this.createPayload(
          'google',
          'search',
          'Google · Search',
          query ? `"${query}"` : undefined,
          { query },
          'low'
        ),
      };
    }

    // ─── 4. WhatsApp ───────────────────────────────────────────────────────
    if (lower.includes('whatsapp')) {
      if (lower.includes('open')) {
        return {
          actionPayload: this.createPayload('whatsapp', 'open', 'WhatsApp · Open', undefined, {}, 'low'),
        };
      }

      // Check WhatsApp call
      if (
        lower.startsWith('call ') ||
        lower.includes('call on whatsapp') ||
        lower.includes('whatsapp call') ||
        lower.includes('make a call') ||
        lower.includes('voice call')
      ) {
        const contact = cleaned
          .replace(/^(?:make a\s+)?(?:whatsapp\s+)?(?:voice\s+)?call\s+(?:to\s+)?/i, '')
          .replace(/\s+(?:on|via|in)\s+whatsapp$/i, '')
          .trim();

        return {
          actionPayload: this.createPayload(
            'whatsapp',
            'call',
            'WhatsApp · Voice Call',
            contact ? `Call: ${contact}` : undefined,
            { contact, phone: contact },
            'medium',
            true,
            `Start WhatsApp call with ${contact || 'contact'}?`
          ),
        };
      }

      // "send Rahul a WhatsApp message saying I'll call you later"
      // "message Rahul on WhatsApp: I'll be late"
      const match1 = cleaned.match(/(?:send|message)\s+([a-zA-Z0-9_\s]+?)\s+(?:a\s+)?whatsapp\s+message\s+(?:saying|that|:)?\s*(.*)/i);
      const match2 = cleaned.match(/whatsapp\s+(?:message\s+)?(?:to\s+)?([a-zA-Z0-9_\s]+?)\s+(?:saying|that|:)?\s*(.*)/i);
      const match3 = cleaned.match(/message\s+([a-zA-Z0-9_\s]+?)\s+on\s+whatsapp\s*[:,-]?\s*(.*)/i);

      let contact = '';
      let message = '';

      if (match1) {
        contact = match1[1].trim();
        message = match1[2].trim();
      } else if (match2) {
        contact = match2[1].trim();
        message = match2[2].trim();
      } else if (match3) {
        contact = match3[1].trim();
        message = match3[2].trim();
      } else {
        contact = cleaned.replace(/.*whatsapp\s*(?:to\s*)?/i, '').trim();
      }

      return {
        actionPayload: this.createPayload(
          'whatsapp',
          'send_message',
          'WhatsApp · Send Message',
          contact ? `To: ${contact}` : undefined,
          { contact, message: message || "Hello! I'll call you later." },
          'medium',
          true,
          `Send WhatsApp message to ${contact || 'contact'}?`
        ),
      };
    }

    // ─── 5. Telegram ───────────────────────────────────────────────────────
    if (lower.includes('telegram')) {
      if (lower.includes('open')) {
        return {
          actionPayload: this.createPayload('telegram', 'open', 'Telegram · Open', undefined, {}, 'low'),
        };
      }

      // "send Priya on Telegram that the meeting starts at 5"
      // "send this message to John on Telegram"
      const match1 = cleaned.match(/(?:send|message)\s+([a-zA-Z0-9_\s]+?)\s+on\s+telegram\s+(?:that|saying|:)?\s*(.*)/i);
      const match2 = cleaned.match(/(?:send|message)\s+(?:this\s+message\s+to\s+)?([a-zA-Z0-9_\s]+?)\s+on\s+telegram/i);
      const match3 = cleaned.match(/telegram\s+(?:message\s+)?(?:to\s+)?([a-zA-Z0-9_\s]+?)\s*[:,-]?\s*(.*)/i);

      let contact = '';
      let message = '';

      if (match1) {
        contact = match1[1].trim();
        message = match1[2].trim();
      } else if (match3) {
        contact = match3[1].trim();
        message = match3[2].trim();
      } else if (match2) {
        contact = match2[1].trim();
        message = '';
      } else {
        contact = cleaned.replace(/.*telegram\s*(?:to\s*)?/i, '').trim();
      }

      return {
        actionPayload: this.createPayload(
          'telegram',
          'send_message',
          'Telegram · Send Message',
          contact ? `To: ${contact}` : undefined,
          { contact, message: message || 'Hello!' },
          'medium',
          true,
          `Send Telegram message to ${contact || 'contact'}?`
        ),
      };
    }

    // ─── 5b. SMS / Messages ────────────────────────────────────────────────
    if (
      lower.includes('sms') ||
      lower.startsWith('text ') ||
      lower.startsWith('send text ') ||
      lower.startsWith('send a text ') ||
      lower.includes('text message')
    ) {
      if (lower === 'open sms' || lower === 'open messages') {
        return {
          actionPayload: this.createPayload('sms', 'open', 'Messages · Open', undefined, {}, 'low'),
        };
      }

      // "send sms to Rahul saying I'll be late"
      // "send an sms to Rahul: I'll be late"
      // "sms Rahul saying I'll be late"
      // "text Rahul I will call you later"
      // "send message to Rahul on sms"
      let contact = '';
      let message = '';

      const smsPrefix = '(?:send\\s+(?:an?\\s+)?sms\\s+to|sms\\s+to|sms|send\\s+(?:a\\s+)?text\\s+(?:message\\s+)?to|text)';
      const match1 = cleaned.match(new RegExp(`${smsPrefix}\\s+(.+?)\\s+(?:saying|that|with\\s+message|message)\\s*[:,-]?\\s*(.*)$`, 'i'))
        || cleaned.match(new RegExp(`${smsPrefix}\\s+(.+?)\\s*[:,-]\\s*(.+)$`, 'i'));
      const match2 = cleaned.match(/(?:message|send message to)\s+(.+?)\s+(?:on|via)\s+sms\s*[:,-]?\s*(.*)/i);

      if (match1) {
        contact = match1[1].trim();
        message = match1[2].trim();
      } else if (match2) {
        contact = match2[1].trim();
        message = match2[2].trim();
      } else {
        contact = cleaned.replace(/.*(?:sms|text)\s*(?:to\s*)?/i, '').trim();
      }

      contact = contact.replace(/^(?:to|my)\s+/i, '').trim();

      if (!message) {
        message = "Hello! I'll call you later.";
      }

      return {
        actionPayload: this.createPayload(
          'sms',
          'send_message',
          'Messages · Send SMS',
          contact ? `To: ${contact}` : undefined,
          { contact, phone: contact, message },
          useSettingsStore.getState().appPermissions?.sms === 'CONFIRM' ? 'high' : 'low',
          useSettingsStore.getState().appPermissions?.sms === 'CONFIRM',
          `Send SMS to ${contact || 'contact'}?`
        ),
      };
    }

    // ─── 6. Phone / Call (Direct Voice Call without confirmation prompt) ────
    if (
      lower.startsWith('call ') ||
      lower.startsWith('phone ') ||
      lower.startsWith('dial ') ||
      lower.startsWith('make a call to ') ||
      lower.startsWith('make a phone call to ')
    ) {
      const isSpeaker = /\b(?:on speaker|in speaker|on speakerphone|in speakerphone|speakerphone|speaker|loudspeaker)\b/i.test(cleaned);
      const rawTarget = cleaned
        .replace(/^(?:make a (?:phone )?call to|call|phone|dial)\s+/i, '')
        .replace(/\b(?:on speaker|in speaker|on speakerphone|in speakerphone|speakerphone|speaker|loudspeaker)\b/gi, '')
        .replace(/^(?:to|my)\s+/i, '')
        .replace(/\s+(?:please|now)$/i, '')
        .trim();
      const typeHintMatch = rawTarget.match(/^(.*?)\s+(?:on\s+)?(mobile|work|home|office)(?:\s+number)?$/i);
      const target = typeHintMatch && typeHintMatch[1].trim() ? typeHintMatch[1].trim() : rawTarget;
      const phoneTypeHint =
        typeHintMatch && typeHintMatch[1].trim() ? typeHintMatch[2].toLowerCase() : undefined;
      return {
        actionPayload: this.createPayload(
          'phone',
          'call',
          isSpeaker ? 'Phone · Call on Speaker' : 'Phone · Direct Call',
          target,
          { contact: target, phone: target, speaker: isSpeaker, phoneTypeHint },
          'high',
          true,
          isSpeaker ? `Call ${target} on speaker?` : `Call ${target}?`
        ),
      };
    }

    // ─── 6b. Phone / Contacts (View Contact Card / Look Up Contact) ──────────
    const contactViewRegex = /^(?:open\s+(?:the\s+)?contact\s+(?:for\s+|of\s+)?|open\s+(.+?)\s+contact$|view\s+(?:the\s+)?contact\s+(?:for\s+|of\s+)?|view\s+(.+?)\s+contact$|show\s+(?:the\s+)?contact\s+(?:for\s+|of\s+)?|show\s+(.+?)\s+contact$|find\s+(?:the\s+)?contact\s+(?:for\s+|of\s+)?|find\s+(.+?)\s+contact$|look\s+up\s+(?:the\s+)?contact\s+(?:for\s+|of\s+)?|look\s+up\s+(.+?)\s+contact$|search\s+contact\s+(?:for\s+)?|contact\s+(?:for\s+|of\s+)?|(.+?)\s+contact(?:'s)?(?:\s+details|\s+info)?$)/i;

    const contactMatch = cleaned.match(contactViewRegex);
    if (contactMatch) {
      const contactTarget = (
        contactMatch[1] ||
        contactMatch[2] ||
        contactMatch[3] ||
        contactMatch[4] ||
        contactMatch[5] ||
        contactMatch[6] ||
        cleaned
          .replace(/^(?:open|view|show|find|look up|search)?\s*(?:the\s+)?contact\s*(?:for|of)?\s*/i, '')
          .replace(/\s*contact(?:'s)?(?:\s+details|\s+info)?$/i, '')
      ).trim();

      const normalizedTarget = contactTarget.toLowerCase();
      if (normalizedTarget && normalizedTarget !== 'contacts' && normalizedTarget !== 'contacts app') {
        const titleName = contactTarget.charAt(0).toUpperCase() + contactTarget.slice(1);
        return {
          actionPayload: this.createPayload(
            'phone',
            'view_contact',
            `Contacts · ${titleName}`,
            contactTarget,
            { contact: contactTarget, phone: contactTarget },
            'low'
          ),
        };
      }
    }

    // ─── 7. Maps / Navigation ──────────────────────────────────────────────
    if (lower.startsWith('navigate to ') || lower.startsWith('directions to ') || lower.includes('google maps')) {
      const destination = cleaned.replace(/.*(?:navigate to|directions to|google maps(?:\s+(?:and|for))?)\s+/i, '').trim();
      return {
        actionPayload: this.createPayload(
          'maps',
          'navigate',
          'Google Maps · Navigate',
          destination ? `"${destination}"` : undefined,
          { query: destination, instruction: cleaned } as Record<string, unknown>,
          'low'
        ),
      };
    }

    // ─── 8. Device Hardware & Connectivity ──────────────────────────────────
    if (lower.includes('wifi') || lower.includes('wi-fi')) {
      const enable = !lower.includes('off') && !lower.includes('disable');
      return {
        actionPayload: this.createPayload(
          'system',
          'wifi',
          'System · Wi-Fi Controls',
          enable ? 'Turn ON Wi-Fi' : 'Turn OFF Wi-Fi',
          { enabled: enable },
          'low'
        ),
      };
    }

    if (lower.includes('hotspot') || lower.includes('tethering')) {
      const enable = !lower.includes('off') && !lower.includes('disable');
      return {
        actionPayload: this.createPayload(
          'system',
          'hotspot',
          'System · Hotspot Settings',
          enable ? 'Turn ON Hotspot' : 'Turn OFF Hotspot',
          { enabled: enable },
          'low'
        ),
      };
    }

    if (lower.includes('mobile net') || lower.includes('mobile data') || lower.includes('cellular') || lower.includes('turn on data') || lower.includes('turn off data')) {
      const enable = !lower.includes('off') && !lower.includes('disable');
      return {
        actionPayload: this.createPayload(
          'system',
          'mobile_data',
          'System · Cellular & Mobile Data',
          enable ? 'Turn ON Data' : 'Turn OFF Data',
          { enabled: enable },
          'low'
        ),
      };
    }

    if (lower.includes('bluetooth')) {
      return {
        actionPayload: this.createPayload(
          'system',
          'bluetooth',
          'System · Bluetooth Settings',
          undefined,
          {},
          'low'
        ),
      };
    }

    if (lower.includes('torch') || lower.includes('flashlight')) {
      const enable = !lower.includes('off') && !lower.includes('disable');
      return {
        actionPayload: this.createPayload(
          'system',
          'torch',
          'System · Flashlight',
          enable ? 'Turn ON' : 'Turn OFF',
          { enabled: enable },
          'low'
        ),
      };
    }

    if (lower.includes('battery') || lower.includes('power level')) {
      return {
        actionPayload: this.createPayload(
          'system',
          'battery',
          'System · Battery Status',
          undefined,
          {},
          'low'
        ),
      };
    }

    // ─── 9. Generic App Launcher ("open Instagram", "launch Spotify", "open Chrome", etc.) ──
    const openAppMatch = cleaned.match(/^(?:open\s+my|go\s+to\s+my|go\s+to|open|launch|start)\s+([a-zA-Z0-9_\s]+)$/i);
    if (openAppMatch) {
      let rawName = openAppMatch[1].trim();
      rawName = rawName.replace(/^(?:my|the)\s+/i, '').trim();
      const appName = rawName.toLowerCase();
      const KNOWN_PACKAGES: Record<string, string> = {
        'whatsapp': 'com.whatsapp',
        'whatsapp business': 'com.whatsapp.w4b',
        'telegram': 'org.telegram.messenger',
        'instagram': 'com.instagram.android',
        'insta': 'com.instagram.android',
        'facebook': 'com.facebook.katana',
        'fb': 'com.facebook.katana',
        'twitter': 'com.twitter.android',
        'x': 'com.twitter.android',
        'spotify': 'com.spotify.music',
        'netflix': 'com.netflix.mediaclient',
        'chrome': 'com.android.chrome',
        'google chrome': 'com.android.chrome',
        'youtube': 'com.google.android.youtube',
        'youtube music': 'com.google.android.apps.youtube.music',
        'music': 'com.google.android.apps.youtube.music',
        'calculator': 'com.google.android.calculator',
        'calendar': 'com.google.android.calendar',
        'camera': 'com.android.camera',
        'photos': 'com.google.android.apps.photos',
        'gallery': 'com.google.android.apps.photos',
        'play store': 'com.android.vending',
        'google play': 'com.android.vending',
        'playstore': 'com.android.vending',
        'gmail': 'com.google.android.gm',
        'mail': 'com.google.android.gm',
        'maps': 'com.google.android.apps.maps',
        'google maps': 'com.google.android.apps.maps',
        'settings': 'com.android.settings',
        'phonepe': 'com.phonepe.app',
        'paytm': 'net.one97.paytm',
        'flipkart': 'com.flipkart.android',
        'amazon': 'in.amazon.mShop.android.shopping',
        'chatgpt': 'com.openai.chatgpt',
        'grok': 'ai.x.grok',
        'perplexity': 'ai.perplexity.comet',
        'hotstar': 'in.startv.hotstar',
        'edge': 'com.microsoft.emmx',
        'brave': 'com.brave.browser',
        'clock': 'com.google.android.deskclock',
        'messages': 'com.google.android.apps.messaging',
        'sms': 'com.google.android.apps.messaging',
        'phone': 'com.google.android.dialer',
        'dialer': 'com.google.android.dialer',
        'wynk': 'tv.accedo.airtel.wynk',
        'jio': 'com.jio.myjio',
      };

      const matchedPackage = KNOWN_PACKAGES[appName] || appName;
      return {
        actionPayload: this.createPayload(
          'system',
          'open_app',
          `Launch · ${rawName.charAt(0).toUpperCase() + rawName.slice(1)}`,
          undefined,
          { packageName: matchedPackage, appName: rawName },
          'low'
        ),
      };
    }
    return null;
  }

  /**
   * Executes an authorized action payload through its registered handler.
   */
  public async executeAction(
    payload: AgentActionPayload,
    isConfirmedByUser = false,
  ): Promise<HandlerResult> {
    const userPerm = useSettingsStore.getState().appPermissions?.[payload.app] ?? 'FULL';
    if (userPerm === 'BLOCKED') {
      return {
        success: false,
        message: `Action blocked: ${payload.app.toUpperCase()} is blocked in App Permissions settings.`,
      };
    }
    const effectiveConfirmation = shouldRequireActionConfirmation(
      payload.riskLevel,
      payload.requiresConfirmation,
      userPerm,
      payload.securityTier,
      payload.app
    );
    if (effectiveConfirmation && !isConfirmedByUser) {
      return {
        success: false,
        message: 'Explicit user confirmation is required. No action was performed.',
      };
    }

    const handler = this.handlers.get(payload.app);
    if (!handler) {
      return {
        success: false,
        message: `No handler registered for application: ${payload.app}`,
      };
    }

    // Update contextual memory
    this.updateContext({
      previousApp: payload.app,
      previousQuery: payload.details.query || payload.details.songOrArtist,
      previousContact: payload.details.contact,
      previousPhone: payload.details.phone,
      previousAction: payload.action,
      previousOrdinalIndex: payload.details.index,
    });

    try {
      const res = await handler.handle(payload.action, payload.details);
      return res;
    } catch (err: unknown) {
      return {
        success: false,
        message: `Execution failed: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  private createPayload(
    app: AppTarget,
    action: string,
    title: string,
    subtitle?: string,
    details: Record<string, unknown> = {},
    riskLevel: RiskLevel = 'low',
    requiresConfirmation = false,
    confirmationPrompt?: string
  ): AgentActionPayload {
    const userPerm = useSettingsStore.getState().appPermissions?.[app] ?? 'FULL';
    const effectiveConfirmation = shouldRequireActionConfirmation(
      riskLevel,
      requiresConfirmation,
      userPerm,
      undefined,
      app
    );

    return {
      id: `act_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      app,
      action,
      title,
      subtitle,
      details,
      riskLevel,
      state: effectiveConfirmation ? 'CONFIRMATION_REQUIRED' : 'INTENT_DETECTED',
      requiresConfirmation: effectiveConfirmation,
      confirmationPrompt,
      createdAt: Date.now(),
    };
  }
}
