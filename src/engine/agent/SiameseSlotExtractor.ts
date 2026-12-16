import type { CanonicalIntentId } from './IntentTaxonomy';

export interface SlotExtractionResult {
  /** True when all required parameters for direct skill execution were extracted */
  complete: boolean;
  params: Record<string, unknown>;
}

const TIME_EXPRESSION_REGEX =
  /\b(?:in\s+\d+\s+(?:minutes?|mins?|hours?|hrs?|days?)|(?:next\s+)?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)(?:\s+at\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?)?|tomorrow(?:\s+(?:morning|afternoon|evening|night)|\s+at\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?)?|today(?:\s+at\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?)?|tonight|this\s+(?:morning|afternoon|evening)|at\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\b/i;

function stripConversationalPrefix(text: string): string {
  return text
    .trim()
    .replace(/^(?:hey\s+agent|ok\s+agent|hello\s+agent|agent|kyvanta)[,:\s]*/i, '')
    .replace(/^(?:please|can\s+you|could\s+you|would\s+you)\s+/i, '')
    .trim();
}

/**
 * Lightweight deterministic slot extractor paired with LIDSNet intent predictions.
 * Allows high-frequency paraphrased skills to execute without an LLM round-trip
 * when required slots are present.
 */
export class SiameseSlotExtractor {
  static extract(intentId: CanonicalIntentId, utterance: string): SlotExtractionResult {
    const cleaned = stripConversationalPrefix(utterance);
    if (!cleaned) {
      return { complete: false, params: {} };
    }

    if (
      intentId === 'skill.notes.list' ||
      intentId === 'skill.reminders.list' ||
      intentId === 'skill.calendar.list' ||
      intentId === 'skill.notifications.list' ||
      intentId === 'skill.notifications.summarize'
    ) {
      return { complete: true, params: {} };
    }

    switch (intentId) {
      case 'skill.notes.create': {
        const content = cleaned
          .replace(
            /^(?:jot\s+down|save|take|create|write|add|make|note\s+down)\s+(?:a\s+)?(?:quick\s+)?(?:note|memo)(?:\s+(?:about|that|saying))?\s*/i,
            ''
          )
          .replace(/^write\s+this\s+down(?:\s+for\s+me)?[:,\s]*/i, '')
          .trim();
        if (!content) return { complete: false, params: {} };
        return {
          complete: true,
          params: { title: 'Note', content },
        };
      }

      case 'skill.reminders.create': {
        let body = cleaned
          .replace(
            /^(?:don'?t\s+let\s+me\s+forget\s+(?:to\s+)?|remind\s+me\s+(?:to\s+)?|ping\s+me\s+|set\s+(?:an?\s+)?(?:alarm\s+)?reminder\s+(?:for|to|about)?\s*)/i,
            ''
          )
          .trim();

        const whenMatch = body.match(TIME_EXPRESSION_REGEX);
        const dueTime = whenMatch?.[0]?.trim() || 'in 1 hour';
        if (whenMatch && whenMatch.index !== undefined) {
          body = (
            body.slice(0, whenMatch.index) +
            ' ' +
            body.slice(whenMatch.index + whenMatch[0].length)
          )
            .replace(/^\s*(?:about|to|for)\s+/i, '')
            .replace(/\s+/g, ' ')
            .trim();
        } else {
          body = body.replace(/^(?:about|to|for)\s+/i, '').trim();
        }

        if (!body) return { complete: false, params: { dueTime } };
        return {
          complete: true,
          params: { title: body, dueTime },
        };
      }

      case 'skill.phone.call': {
        const contact = cleaned
          .replace(/^(?:give\s+|place\s+(?:a\s+)?call\s+to\s+|call\s+|dial\s+|ring\s+)/i, '')
          .replace(/\s+(?:a\s+)?(?:phone\s+)?call$/i, '')
          .replace(/\s+on\s+speaker$/i, '')
          .replace(/\s+right\s+now$/i, '')
          .trim();
        if (!contact) return { complete: false, params: {} };
        const isPhone = /^[+\d\s().-]{5,}$/.test(contact);
        return {
          complete: true,
          params: isPhone ? { phoneNumber: contact } : { contact },
        };
      }

      case 'skill.whatsapp.send':
      case 'skill.sms.send': {
        const msgSplit = cleaned.match(/^(.+?)\s+(?:saying|that)\s+(.+)$/i);
        const targetPart = msgSplit ? msgSplit[1] : cleaned;
        const message = msgSplit ? msgSplit[2].trim() : '';

        const contact = targetPart
          .replace(
            /^(?:shoot\s+(?:a\s+)?(?:quick\s+)?(?:text|sms|message)\s+(?:to\s+)?|ping\s+|send\s+(?:an?\s+)?(?:whatsapp\s+|sms\s+|text\s+)?(?:message\s+)?(?:to\s+)?|message\s+|text\s+)/i,
            ''
          )
          .replace(/\s+on\s+(?:whatsapp|sms|text)$/i, '')
          .trim();

        if (!contact) return { complete: false, params: {} };
        return {
          complete: true,
          params: message ? { contact, message } : { contact },
        };
      }

      case 'skill.personal_memory.remember': {
        const fact = cleaned
          .replace(/^(?:remember\s+(?:that\s+)?|keep\s+in\s+mind\s+(?:that\s+)?|store\s+(?:this\s+fact\s+in\s+memory[:,\s]*)?)/i, '')
          .trim();
        if (!fact) return { complete: false, params: {} };
        return {
          complete: true,
          params: { fact },
        };
      }

      case 'skill.calculator.eval': {
        const expr = cleaned
          .replace(/^(?:calculate|compute|what\s+is|evaluate)\s+/i, '')
          .replace(/\bplus\b/gi, '+')
          .replace(/\bminus\b/gi, '-')
          .replace(/\b(?:times|multiplied\s+by)\b/gi, '*')
          .replace(/\bdivided\s+by\b/gi, '/')
          .replace(/[?]+$/, '')
          .trim();
        if (!/\d/.test(expr)) return { complete: false, params: {} };
        return {
          complete: true,
          params: { expression: expr },
        };
      }

      case 'skill.translation.translate': {
        const langMatch = cleaned.match(
          /^(?:translate\s+|convert\s+|how\s+do\s+you\s+say\s+)(.+?)\s+(?:into|to|in)\s+([a-z]+)$/i
        );
        if (!langMatch) return { complete: false, params: {} };
        return {
          complete: true,
          params: {
            text: langMatch[1].replace(/^["']|["']$/g, '').trim(),
            targetLanguage: langMatch[2].trim(),
          },
        };
      }

      default:
        return { complete: false, params: {} };
    }
  }
}
