import { RuntimeFactory } from '../ai/RuntimeFactory';
import { DeterministicActionParser } from './DeterministicActionParser';
import { DialogueIntentClassifier } from './DialogueIntentClassifier';
import { IntentRouter } from './IntentRouter';
import { SiameseIntentClassifier } from './SiameseIntentClassifier';
import type { StructuredCommand } from './contracts/TaskContext';

const WORD_NUMBERS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  first: 1,
  '1st': 1,
  second: 2,
  '2nd': 2,
  third: 3,
  '3rd': 3,
  fourth: 4,
  '4th': 4,
  fifth: 5,
  '5th': 5,
};

function parseWordOrDigitCount(raw: string): number | undefined {
  const lower = raw.trim().toLowerCase();
  if (WORD_NUMBERS[lower] !== undefined) return WORD_NUMBERS[lower];
  const parsed = Number.parseInt(lower, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function parseOrdinalZeroBased(text: string): number | undefined {
  const lower = text.toLowerCase();
  if (/\b(?:fifth|5th|number\s+five|option\s+5)\b/.test(lower)) return 4;
  if (/\b(?:fourth|4th|number\s+four|option\s+4)\b/.test(lower)) return 3;
  if (/\b(?:third|3rd|number\s+three|option\s+3)\b/.test(lower)) return 2;
  if (/\b(?:second|2nd|number\s+two|option\s+2)\b/.test(lower)) return 1;
  if (/\b(?:first|1st|number\s+one|option\s+1)\b/.test(lower)) return 0;
  return undefined;
}

/**
 * Converts natural-language voice/text commands into a typed StructuredCommand.
 * Uses deterministic parsing first (<15ms) and falls back to local LLM JSON
 * only when deterministic rules cannot classify the command.
 */
export class CommandInterpreter {
  private static instance: CommandInterpreter | null = null;

  static getInstance(): CommandInterpreter {
    if (!this.instance) {
      this.instance = new CommandInterpreter();
    }
    return this.instance;
  }

  async interpret(
    utterance: string,
    options: { localModelAvailable?: boolean; currentApp?: string | null; signal?: AbortSignal } = {}
  ): Promise<StructuredCommand> {
    const rawUtterance = utterance.trim();
    if (!rawUtterance) {
      return {
        rawUtterance,
        intent: 'AMBIGUOUS',
        isModification: false,
        confidence: 0,
        clarificationQuestion: 'I did not catch that. What would you like me to do?',
      };
    }

    let cleaned = rawUtterance
      .replace(/^(?:hey\s+agent|ok\s+agent|hello\s+agent|agent|kyvanta)[,:\s]*/i, '')
      .replace(/^(?:please|can\s+you|could\s+you|would\s+you)\s+/i, '')
      .replace(/[.?!,;:]+$/, '')
      .trim();

    let isModification = false;
    const modMatch = cleaned.match(/^(?:actually|instead|wait|no|never\s*mind)[,:\s]+(.+)$/i);
    if (modMatch) {
      isModification = true;
      cleaned = modMatch[1].trim();
    }

    const lower = cleaned.toLowerCase();

    // 1. Cancellation / Stop
    if (/^(?:stop|cancel|abort|never\s*mind|cancel\s+that|stop\s+that)$/i.test(lower)) {
      return {
        rawUtterance,
        intent: 'STOP_CANCEL',
        isModification,
        confidence: 1.0,
      };
    }

    // 2. Resume / Return to paused app
    const returnMatch = cleaned.match(/^(?:return\s+to|go\s+back\s+to|resume)\s+(.+)$/i);
    if (returnMatch) {
      return {
        rawUtterance,
        intent: 'RESUME_TASK',
        app: returnMatch[1].trim().toLowerCase(),
        isModification,
        confidence: 0.96,
      };
    }
    if (/^(?:continue|resume|keep\s+going|go\s+on)$/i.test(lower)) {
      return {
        rawUtterance,
        intent: 'RESUME_TASK',
        isModification,
        confidence: 0.95,
      };
    }

    // 3. Multi-step compound commands (e.g. "Open YouTube, search for recent movie trailers, and play two videos")
    const splitParts = this.splitMultiStep(cleaned);
    if (splitParts.length > 1) {
      const countMatch = cleaned.match(/\bplay\s+(one|two|three|four|five|\d+)\s+videos?\b/i);
      const targetCount = countMatch ? parseWordOrDigitCount(countMatch[1]) : undefined;
      return {
        rawUtterance,
        intent: 'MULTI_STEP',
        subCommands: splitParts,
        targetCount,
        isModification,
        confidence: 0.95,
      };
    }

    // 4. Relative playback / selection ("play the next one", "next one", "previous one")
    if (/^(?:play\s+(?:the\s+)?)?(?:next|following)(?:\s+(?:one|video|result|item))?$/i.test(lower)) {
      return {
        rawUtterance,
        intent: 'PLAY_NEXT',
        relativeOffset: 1,
        isModification,
        confidence: 0.98,
      };
    }
    if (/^(?:play\s+(?:the\s+)?)?(?:previous|last|prior)(?:\s+(?:one|video|result|item))?$/i.test(lower)) {
      return {
        rawUtterance,
        intent: 'PLAY_PREVIOUS',
        relativeOffset: -1,
        isModification,
        confidence: 0.98,
      };
    }

    // 5. Ordinal selection ("play the first one", "choose the third one", "select the 2nd result")
    const ordinalMatch = cleaned.match(
      /^(?:play|open|select|choose|pick|tap|click)\s+(?:the\s+)?(first|1st|second|2nd|third|3rd|fourth|4th|fifth|5th|number\s+(?:one|two|three|four|five)|option\s+[1-5])(?:\s+(?:one|video|result|item))?$/i
    );
    if (ordinalMatch) {
      const idx = parseOrdinalZeroBased(ordinalMatch[1]);
      if (idx !== undefined) {
        return {
          rawUtterance,
          intent: /^(?:play)\b/i.test(lower) ? 'PLAY_ITEM' : 'SELECT_ITEM',
          ordinalIndex: idx,
          isModification,
          confidence: 0.98,
        };
      }
    }

    // 6. Anaphoric play ("play it", "play that", "open it", "do the same")
    if (/^(?:play|open|select)\s+(?:it|that|this|that\s+one)$/i.test(lower)) {
      return {
        rawUtterance,
        intent: 'PLAY_ITEM',
        isModification,
        confidence: 0.92,
      };
    }
    if (/^(?:do\s+the\s+same|same\s+thing|repeat\s+that)$/i.test(lower)) {
      return {
        rawUtterance,
        intent: 'RESUME_TASK',
        isModification,
        confidence: 0.9,
      };
    }

    // 7. Ambiguous "search for another"
    if (/^(?:search\s+(?:for\s+)?another(?:\s+one)?|find\s+another(?:\s+one)?)$/i.test(lower)) {
      return {
        rawUtterance,
        intent: 'AMBIGUOUS',
        isModification,
        confidence: 0.9,
        clarificationQuestion: 'What would you like me to search for?',
      };
    }

    // 8. Search command ("search for recent movie trailers", "search YouTube for trailers")
    const searchAppMatch = cleaned.match(/^(?:search|look\s+up|find)\s+(?:on\s+)?(youtube|google|chrome|browser|maps)\s+(?:for\s+)?(.+)$/i);
    if (searchAppMatch) {
      return {
        rawUtterance,
        intent: 'SEARCH',
        app: searchAppMatch[1].trim().toLowerCase(),
        query: searchAppMatch[2].trim(),
        isModification,
        confidence: 0.96,
      };
    }
    const searchMatch = cleaned.match(/^(?:search(?:\s+for)?|look\s+up|find)\s+(.+)$/i);
    if (searchMatch) {
      return {
        rawUtterance,
        intent: 'SEARCH',
        app: options.currentApp ?? undefined,
        query: searchMatch[1].trim(),
        isModification,
        confidence: 0.95,
      };
    }

    // 9. Play N videos ("play two videos")
    const playCountMatch = cleaned.match(/^play\s+(one|two|three|four|five|\d+)\s+videos?$/i);
    if (playCountMatch) {
      return {
        rawUtterance,
        intent: 'PLAY_ITEM',
        ordinalIndex: 0,
        targetCount: parseWordOrDigitCount(playCountMatch[1]) ?? 1,
        isModification,
        confidence: 0.95,
      };
    }

    // 10. Navigation & Switch App
    if (/^(?:go\s+back|back|take\s+me\s+back)$/i.test(lower)) {
      return {
        rawUtterance,
        intent: 'GO_BACK',
        isModification,
        confidence: 1.0,
      };
    }
    if (/^(?:scroll|swipe)\s+(up|down|left|right)$/i.test(lower)) {
      const dir = lower.match(/(up|down|left|right)/i)?.[1] as 'up' | 'down' | 'left' | 'right';
      return {
        rawUtterance,
        intent: 'SCROLL',
        direction: dir,
        isModification,
        confidence: 1.0,
      };
    }
    const switchMatch = cleaned.match(/^(?:switch\s+to|switch\s+app\s+to)\s+(.+)$/i);
    if (switchMatch) {
      return {
        rawUtterance,
        intent: 'SWITCH_APP',
        app: switchMatch[1].trim().toLowerCase(),
        isModification,
        confidence: 0.97,
      };
    }

    // 11. Deterministic Action Parser & IntentRouter
    const deterministic = DeterministicActionParser.parse(cleaned);
    if (deterministic) {
      if (deterministic.action === 'OPEN_APP' || deterministic.action === 'LAUNCH_APP') {
        return {
          rawUtterance,
          intent: 'OPEN_APP',
          app: (deterministic.target || '').toLowerCase(),
          isModification,
          confidence: deterministic.confidence,
        };
      }
      if (deterministic.action === 'SWITCH_APP') {
        return {
          rawUtterance,
          intent: 'SWITCH_APP',
          app: (deterministic.target || '').toLowerCase(),
          isModification,
          confidence: deterministic.confidence,
        };
      }
    }

    const routed = IntentRouter.getInstance().parseIntent(cleaned);
    if (routed?.clarificationQuestion) {
      return {
        rawUtterance,
        intent: 'AMBIGUOUS',
        isModification,
        confidence: 0.7,
        clarificationQuestion: routed.clarificationQuestion,
      };
    }
    if (routed?.actionPayload) {
      const p = routed.actionPayload;
      if (p.action === 'open') {
        return {
          rawUtterance,
          intent: 'OPEN_APP',
          app: p.app,
          isModification,
          confidence: 0.92,
        };
      }
      if (p.action === 'search' || p.action === 'search_and_play') {
        return {
          rawUtterance,
          intent: 'SEARCH',
          app: p.app,
          query: p.details.query || p.details.songOrArtist,
          isModification,
          confidence: 0.92,
        };
      }
    }

    // 12. Informational question guard — do not misclassify Q&A as device automation
    if (DialogueIntentClassifier.isInformationRequest(cleaned) && !DialogueIntentClassifier.isDirectActionRequest(cleaned)) {
      return {
        rawUtterance,
        intent: 'GENERAL_QA',
        isModification,
        confidence: 0.9,
      };
    }

    // 12b. Tier 1.5 LIDSNet-style Siamese semantic intent classifier (<20ms, offline)
    const siamese = await SiameseIntentClassifier.getInstance().classify(cleaned, {
      signal: options.signal,
    });
    if (siamese?.isConfident && siamese.entry.commandIntent) {
      const mappedIntent = siamese.entry.commandIntent;
      const requiresEntitySlots =
        mappedIntent === 'OPEN_APP' ||
        mappedIntent === 'SWITCH_APP' ||
        mappedIntent === 'SEARCH' ||
        mappedIntent === 'PLAY_ITEM';

      // Only short-circuit parameterless control/navigation/Q&A intents here;
      // entity-bearing commands fall through to LLM slot extraction if needed.
      if (!requiresEntitySlots) {
        const direction =
          siamese.entry.id === 'command.scroll_down'
            ? 'down'
            : siamese.entry.id === 'command.scroll_up'
              ? 'up'
              : undefined;
        return {
          rawUtterance,
          intent: mappedIntent,
          app: options.currentApp ?? undefined,
          direction,
          isModification,
          confidence: siamese.prediction.confidence,
        };
      }
    }

    // 13. Local LLM structured JSON fallback (never cloud)
    const runtime = RuntimeFactory.getRuntime();
    const modelReady =
      options.localModelAvailable !== undefined ? options.localModelAvailable : runtime.isReady();
    if (modelReady) {
      const prompt =
        `Classify the Android voice command into JSON: {"intent":"OPEN_APP"|"SEARCH"|"PLAY_ITEM"|"PLAY_NEXT"|"SELECT_ITEM"|"GO_BACK"|"STOP_CANCEL"|"SWITCH_APP"|"GENERAL_QA","app":string|null,"query":string|null,"ordinalIndex":number|null}.\n` +
        `CurrentApp: ${options.currentApp ?? 'none'}\nCommand: "${cleaned}"`;
      try {
        const output = await runtime.generate(prompt, { maxTokens: 90, signal: options.signal });
        const match = output.match(/\{[\s\S]*\}/);
        if (match) {
          const parsed = JSON.parse(match[0]) as Partial<StructuredCommand>;
          if (parsed.intent) {
            return {
              rawUtterance,
              intent: parsed.intent,
              app: parsed.app?.toLowerCase(),
              query: parsed.query ?? undefined,
              ordinalIndex: typeof parsed.ordinalIndex === 'number' ? parsed.ordinalIndex : undefined,
              isModification,
              confidence: 0.78,
            };
          }
        }
      } catch {
        // Fall through to GENERAL_QA / AMBIGUOUS
      }
    }

    return {
      rawUtterance,
      intent: 'GENERAL_QA',
      isModification,
      confidence: 0.5,
    };
  }

  private splitMultiStep(cleaned: string): string[] {
    const parts = cleaned
      .split(/\s*(?:,\s*(?:and\s+then|and|then)\s+|,\s+|\s+and\s+then\s+|\s+then\s+|\s+and\s+(?=(?:tap|click|press|open|launch|start|scroll|swipe|type|search|find|play|go)\b))\s*/i)
      .map((p) => p.trim())
      .filter((p) => p.length > 0);
    return parts;
  }
}
