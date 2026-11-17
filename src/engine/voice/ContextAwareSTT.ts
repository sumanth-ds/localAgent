/**
 * PHASE 5: Context-Aware Language Modeling
 * Injects conversation context, app state, and user vocabulary into STT
 * Disambiguates homophones and boosts contextually relevant words
 */

export interface ConversationContext {
  history: string[]; // Recent conversation turns
  activeApp?: string; // Current foreground app
  timeOfDay: 'morning' | 'afternoon' | 'evening' | 'night';
  userLocation?: string;
  audioHistoryDuration: number; // Total audio captured (ms)
}

export interface LanguageModelBoost {
  boostWords: Map<string, number>; // word → boost factor
  boostFactor: number; // global multiplier
  contextPhrases: string[]; // multi-word phrases to boost
}

export class ContextAwareSTT {
  private conversationHistory: string[] = [];
  private maxHistoryLength = 10;

  /**
   * Inject context into STT decoder to boost relevant vocabulary
   */
  injectContext(params: {
    conversationHistory: string[];
    currentApp?: string;
    timeOfDay: 'morning' | 'afternoon' | 'evening' | 'night';
    userVocabulary: string[];
    userLocation?: string;
  }): LanguageModelBoost {
    const boostWords = new Map<string, number>();
    const contextPhrases: string[] = [];

    // 1. Boost words from recent conversation (recency bias)
    params.conversationHistory.slice(-3).forEach((utterance, idx) => {
      const recencyWeight = 1.2 + idx * 0.3; // Most recent = highest boost
      utterance.split(/\s+/).forEach((word) => {
        const normalized = word.toLowerCase().replace(/[^a-z0-9'-]/g, '');
        if (normalized.length > 2) {
          const existing = boostWords.get(normalized) || 1.0;
          boostWords.set(normalized, Math.max(existing, recencyWeight));
        }
      });
    });

    // 2. App-specific vocabulary boosting
    const appVocab = this.getAppVocabulary(params.currentApp);
    appVocab.words.forEach((word) => {
      boostWords.set(word, 2.0);
    });
    contextPhrases.push(...appVocab.phrases);

    // 3. Time-of-day context
    const timeVocab = this.getTimeOfDayVocabulary(params.timeOfDay);
    timeVocab.forEach((word) => {
      boostWords.set(word, 1.5);
    });

    // 4. User's personal vocabulary (frequently used words)
    params.userVocabulary.slice(0, 100).forEach((word) => {
      const normalized = word.toLowerCase();
      const existing = boostWords.get(normalized) || 1.0;
      boostWords.set(normalized, Math.max(existing, 1.8));
    });

    // 5. Location-based vocabulary
    if (params.userLocation) {
      const locationVocab = this.getLocationVocabulary(params.userLocation);
      locationVocab.forEach((word) => {
        boostWords.set(word, 1.4);
      });
    }

    return {
      boostWords,
      boostFactor: 1.5,
      contextPhrases,
    };
  }

  /**
   * Get app-specific vocabulary and phrases
   */
  private getAppVocabulary(appName?: string): { words: string[]; phrases: string[] } {
    const vocabularies: Record<string, { words: string[]; phrases: string[] }> = {
      maps: {
        words: ['navigate', 'directions', 'route', 'address', 'street', 'highway', 'exit', 'turn', 'left', 'right'],
        phrases: ['take me to', 'directions to', 'how far is', 'fastest route'],
      },
      messages: {
        words: ['text', 'message', 'send', 'reply', 'call', 'contact', 'phone'],
        phrases: ['send a text', 'text message', 'reply to', 'call back'],
      },
      music: {
        words: ['play', 'song', 'album', 'artist', 'playlist', 'pause', 'skip', 'next', 'previous'],
        phrases: ['play music', 'next song', 'pause music', 'play playlist'],
      },
      calendar: {
        words: ['meeting', 'appointment', 'schedule', 'event', 'reminder', 'tomorrow', 'today'],
        phrases: ['schedule a meeting', 'set a reminder', 'create event'],
      },
      email: {
        words: ['email', 'send', 'compose', 'inbox', 'reply', 'forward', 'subject'],
        phrases: ['send email', 'check email', 'reply to email'],
      },
      weather: {
        words: ['weather', 'temperature', 'forecast', 'rain', 'sunny', 'cloudy', 'storm'],
        phrases: ['weather forecast', 'will it rain', 'temperature today'],
      },
    };

    return vocabularies[appName?.toLowerCase() || ''] || { words: [], phrases: [] };
  }

  /**
   * Get time-of-day contextual vocabulary
   */
  private getTimeOfDayVocabulary(timeOfDay: 'morning' | 'afternoon' | 'evening' | 'night'): string[] {
    const vocabularies = {
      morning: ['breakfast', 'coffee', 'alarm', 'wake', 'morning', 'commute', 'work'],
      afternoon: ['lunch', 'meeting', 'work', 'afternoon', 'break'],
      evening: ['dinner', 'home', 'evening', 'relax', 'family'],
      night: ['sleep', 'bed', 'night', 'tomorrow', 'alarm', 'goodnight'],
    };

    return vocabularies[timeOfDay] || [];
  }

  /**
   * Get location-based vocabulary
   */
  private getLocationVocabulary(location: string): string[] {
    // Simplified - in production, use geolocation + local business directory
    if (location.toLowerCase().includes('home')) {
      return ['home', 'house', 'room', 'kitchen', 'bedroom'];
    } else if (location.toLowerCase().includes('work')) {
      return ['work', 'office', 'meeting', 'desk', 'conference'];
    } else if (location.toLowerCase().includes('car')) {
      return ['drive', 'traffic', 'directions', 'navigate', 'gas'];
    }
    return [];
  }

  /**
   * Disambiguate homophones using grammatical and contextual rules
   */
  disambiguateHomophones(transcript: string, context: string[]): string {
    const homophones = [
      {
        words: ['there', 'their', "they're"],
        pattern: /\b(there|their|they're)\b/gi,
      },
      {
        words: ['to', 'too', 'two'],
        pattern: /\b(to|too|two)\b/gi,
      },
      {
        words: ['your', "you're"],
        pattern: /\b(your|you're)\b/gi,
      },
      {
        words: ['its', "it's"],
        pattern: /\b(its|it's)\b/gi,
      },
      {
        words: ['than', 'then'],
        pattern: /\b(than|then)\b/gi,
      },
      {
        words: ['affect', 'effect'],
        pattern: /\b(affect|effect)\b/gi,
      },
    ];

    let corrected = transcript;

    homophones.forEach(({ words, pattern }) => {
      corrected = corrected.replace(pattern, (match, offset) => {
        return this.selectCorrectHomophone(match, words, transcript, context, offset);
      });
    });

    return corrected;
  }

  /**
   * Select correct homophone based on context and grammar
   */
  private selectCorrectHomophone(
    match: string,
    candidates: string[],
    fullText: string,
    context: string[],
    position: number
  ): string {
    const lower = match.toLowerCase();

    // Get surrounding words for context
    const words = fullText.toLowerCase().split(/\s+/);
    const matchIndex = words.findIndex((w, _i) => fullText.toLowerCase().indexOf(w, position) >= 0);
    const prevWord = matchIndex > 0 ? words[matchIndex - 1] : '';
    const nextWord = matchIndex < words.length - 1 ? words[matchIndex + 1] : '';

    // There/Their/They're disambiguation
    if (candidates.includes('there') && candidates.includes('their')) {
      if (lower === "they're" || match === "they're") return "they're";
      
      // "their" before noun (possession)
      if (['house', 'car', 'dog', 'cat', 'phone', 'computer', 'home', 'family'].includes(nextWord)) {
        return 'their';
      }
      
      // "there" for location/existence
      if (['is', 'are', 'was', 'were', 'go', 'over'].includes(prevWord)) {
        return 'there';
      }
      
      // Default: "there" is more common
      return 'there';
    }

    // To/Too/Two disambiguation
    if (candidates.includes('to') && candidates.includes('too')) {
      if (lower === 'two' || /\d/.test(nextWord)) return 'two';
      
      // "too" before adjective or at end of sentence
      if (['much', 'many', 'late', 'early', 'fast', 'slow'].includes(nextWord)) {
        return 'too';
      }
      
      // "to" before verb
      if (['go', 'do', 'make', 'get', 'see', 'have', 'be'].includes(nextWord)) {
        return 'to';
      }
      
      return 'to'; // default
    }

    // Your/You're disambiguation
    if (candidates.includes('your') && candidates.includes("you're")) {
      // "you're" = "you are"
      if (['going', 'right', 'wrong', 'welcome', 'the'].includes(nextWord)) {
        return "you're";
      }
      
      // "your" before noun (possession)
      return 'your';
    }

    // Its/It's disambiguation
    if (candidates.includes('its') && candidates.includes("it's")) {
      // "it's" = "it is" or "it has"
      if (['been', 'a', 'the', 'time', 'okay', 'fine'].includes(nextWord)) {
        return "it's";
      }
      
      // "its" for possession (no apostrophe)
      return 'its';
    }

    // Than/Then disambiguation
    if (candidates.includes('than') && candidates.includes('then')) {
      // "than" for comparisons
      if (['more', 'less', 'better', 'worse', 'bigger', 'smaller'].includes(prevWord)) {
        return 'than';
      }
      
      // "then" for sequence/time
      if (['and', 'but', 'if', 'back'].includes(prevWord)) {
        return 'then';
      }
      
      return 'then'; // default
    }

    // If no rules matched, return original
    return match;
  }

  /**
   * Update conversation history
   */
  addToHistory(utterance: string): void {
    this.conversationHistory.push(utterance);
    if (this.conversationHistory.length > this.maxHistoryLength) {
      this.conversationHistory.shift();
    }
  }

  /**
   * Get conversation history
   */
  getHistory(): string[] {
    return [...this.conversationHistory];
  }

  /**
   * Clear conversation history
   */
  clearHistory(): void {
    this.conversationHistory = [];
  }

  /**
   * Set maximum history length
   */
  setMaxHistoryLength(length: number): void {
    this.maxHistoryLength = Math.max(1, length);
    while (this.conversationHistory.length > this.maxHistoryLength) {
      this.conversationHistory.shift();
    }
  }
}
