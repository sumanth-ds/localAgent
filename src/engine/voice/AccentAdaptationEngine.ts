/**
 * PHASE 3: Accent & Slang Adaptation Engine
 * Handles regional accents, dialects, slang, and code-switching
 * Improves accuracy for non-standard English variations
 */

export interface AccentProfile {
  id: string;
  region: string;
  languageCode: string;
  commonSubstitutions: Map<string, string>;
  phoneticPatterns: string[];
  slangDictionary: Map<string, string>;
  confidence: number;
}

export interface UserProfile {
  detectedAccent?: string;
  vocabulary: string[];
  commonPhrases: string[];
  speakingRate: number; // words per minute
  personalLM?: Map<string, number>; // word → frequency
}

const ACCENT_PROFILES: Record<string, Omit<AccentProfile, 'confidence'>> = {
  'en-US': {
    id: 'en-US',
    region: 'United States',
    languageCode: 'en-US',
    commonSubstitutions: new Map([
      ['going to', 'gonna'],
      ['want to', 'wanna'],
      ['got to', 'gotta'],
    ]),
    phoneticPatterns: [],
    slangDictionary: new Map([
      ['gonna', 'going to'],
      ['wanna', 'want to'],
      ['gotta', 'got to'],
    ]),
  },

  'en-GB': {
    id: 'en-GB',
    region: 'United Kingdom',
    languageCode: 'en-GB',
    commonSubstitutions: new Map([
      ['schedule', 'shedule'],
      ['aluminum', 'aluminium'],
      ['color', 'colour'],
    ]),
    phoneticPatterns: [],
    slangDictionary: new Map([
      ['innit', "isn't it"],
      ['chuffed', 'pleased'],
      ['knackered', 'tired'],
      ['brilliant', 'excellent'],
      ['mate', 'friend'],
      ['rubbish', 'garbage'],
    ]),
  },

  'en-IN': {
    id: 'en-IN',
    region: 'India',
    languageCode: 'en-IN',
    commonSubstitutions: new Map([
      ['v', 'w'],
      ['th', 'd'],
      ['z', 'j'],
    ]),
    phoneticPatterns: [],
    slangDictionary: new Map([
      ['yaar', 'friend'],
      ['acha', 'okay'],
      ['bas', 'enough'],
      ['timepass', 'casual activity'],
      ['prepone', 'reschedule earlier'],
      ['updation', 'update'],
    ]),
  },

  'en-AU': {
    id: 'en-AU',
    region: 'Australia',
    languageCode: 'en-AU',
    commonSubstitutions: new Map([]),
    phoneticPatterns: [],
    slangDictionary: new Map([
      ['arvo', 'afternoon'],
      ['barbie', 'barbecue'],
      ['brekkie', 'breakfast'],
      ['servo', 'service station'],
      ['ta', 'thank you'],
    ]),
  },

  'en-US-AAVE': {
    id: 'en-US-AAVE',
    region: 'US Urban (AAVE)',
    languageCode: 'en-US',
    commonSubstitutions: new Map([
      ['ask', 'aks'],
      ['going to', 'gonna'],
      ['want to', 'wanna'],
    ]),
    phoneticPatterns: [],
    slangDictionary: new Map([
      ['finna', 'going to'],
      ['bet', 'okay'],
      ['cap', 'lie'],
      ['no cap', 'no lie'],
      ['bussin', 'excellent'],
      ['slaps', 'is great'],
      ['lowkey', 'somewhat'],
      ['highkey', 'very much'],
    ]),
  },

  'en-ZA': {
    id: 'en-ZA',
    region: 'South Africa',
    languageCode: 'en-ZA',
    commonSubstitutions: new Map([]),
    phoneticPatterns: [],
    slangDictionary: new Map([
      ['braai', 'barbecue'],
      ['lekker', 'nice'],
      ['howzit', 'hello'],
      ['ja', 'yes'],
    ]),
  },

  'fast-speech': {
    id: 'fast-speech',
    region: 'Universal Fast Speech',
    languageCode: 'en-US',
    commonSubstitutions: new Map([
      ['going to', 'gonna'],
      ['want to', 'wanna'],
      ['got to', 'gotta'],
      ['kind of', 'kinda'],
      ['sort of', 'sorta'],
      ['let me', 'lemme'],
      ['give me', 'gimme'],
      ["don't know", 'dunno'],
      ['what are you', 'watcha'],
      ['did you', 'didja'],
    ]),
    phoneticPatterns: [],
    slangDictionary: new Map(),
  },
};

export class AccentAdaptationEngine {
  private detectedAccent: string | null = null;
  private accentConfidenceScores: Map<string, number> = new Map();
  private userProfile: UserProfile;

  constructor(userProfile?: Partial<UserProfile>) {
    this.userProfile = {
      vocabulary: [],
      commonPhrases: [],
      speakingRate: 150, // average WPM
      personalLM: new Map(),
      ...userProfile,
    };
  }

  /**
   * Detect accent from audio features or initial transcripts
   * This is a simplified heuristic-based approach
   */
  async detectAccent(
    transcript: string,
    _audioFeatures?: { spectralFeatures?: number[] }
  ): Promise<string> {
    if (this.detectedAccent) {
      return this.detectedAccent;
    }

    const normalized = transcript.toLowerCase();
    const scores: Map<string, number> = new Map();

    // Score each accent profile based on slang/pattern matches
    Object.entries(ACCENT_PROFILES).forEach(([accentId, profile]) => {
      let score = 0;

      // Check for slang matches
      profile.slangDictionary.forEach((_, slang) => {
        const regex = new RegExp(`\\b${slang}\\b`, 'gi');
        const matches = (normalized.match(regex) || []).length;
        score += matches * 2;
      });

      // Check for substitution patterns
      profile.commonSubstitutions.forEach((standard, variation) => {
        const regex = new RegExp(`\\b${variation}\\b`, 'gi');
        const matches = (normalized.match(regex) || []).length;
        score += matches;
      });

      scores.set(accentId, score);
    });

    // Find highest scoring accent
    let maxScore = 0;
    let detectedId = 'en-US'; // default

    scores.forEach((score, accentId) => {
      if (score > maxScore) {
        maxScore = score;
        detectedId = accentId;
      }
    });

    // Update confidence scores
    this.accentConfidenceScores = scores;

    // Only set detected accent if confidence is high enough
    if (maxScore > 2) {
      this.detectedAccent = detectedId;
    }

    return detectedId;
  }

  /**
   * Adapt transcript by normalizing slang and accent variations
   */
  adaptTranscript(rawText: string, accentId?: string): string {
    const targetAccent = accentId || this.detectedAccent || 'en-US';
    const profile = ACCENT_PROFILES[targetAccent];

    if (!profile) {
      return rawText;
    }

    let adapted = rawText.toLowerCase();

    // Apply slang normalization
    profile.slangDictionary.forEach((standard, slang) => {
      const regex = new RegExp(`\\b${slang}\\b`, 'gi');
      adapted = adapted.replace(regex, standard);
    });

    // Preserve original capitalization for proper nouns
    return this.preserveCapitalization(rawText, adapted);
  }

  /**
   * Preserve capitalization from original text
   */
  private preserveCapitalization(original: string, adapted: string): string {
    const originalWords = original.split(/\s+/);
    const adaptedWords = adapted.split(/\s+/);
    const result: string[] = [];

    for (let i = 0; i < adaptedWords.length; i++) {
      if (i < originalWords.length && originalWords[i][0] === originalWords[i][0].toUpperCase()) {
        // Capitalize first letter if original was capitalized
        result.push(adaptedWords[i].charAt(0).toUpperCase() + adaptedWords[i].slice(1));
      } else {
        result.push(adaptedWords[i]);
      }
    }

    return result.join(' ');
  }

  /**
   * Build personalized language model from user history
   */
  buildPersonalizedLM(userHistory: string[]): Map<string, number> {
    const wordFrequency = new Map<string, number>();
    const vocabulary = new Set<string>();

    userHistory.forEach((utterance) => {
      const words = utterance.toLowerCase().split(/\s+/);

      words.forEach((word) => {
        // Clean word
        const cleaned = word.replace(/[^a-z0-9'-]/g, '');
        if (cleaned.length > 0) {
          vocabulary.add(cleaned);
          wordFrequency.set(cleaned, (wordFrequency.get(cleaned) || 0) + 1);
        }
      });
    });

    // Update user profile
    this.userProfile.vocabulary = Array.from(vocabulary);
    this.userProfile.personalLM = wordFrequency;

    return wordFrequency;
  }

  /**
   * Extract common phrases (bigrams, trigrams)
   */
  extractCommonPhrases(userHistory: string[], minOccurrences: number = 3): string[] {
    const phraseFrequency = new Map<string, number>();

    userHistory.forEach((utterance) => {
      const words = utterance.toLowerCase().split(/\s+/);

      // Extract bigrams
      for (let i = 0; i < words.length - 1; i++) {
        const bigram = `${words[i]} ${words[i + 1]}`;
        phraseFrequency.set(bigram, (phraseFrequency.get(bigram) || 0) + 1);
      }

      // Extract trigrams
      for (let i = 0; i < words.length - 2; i++) {
        const trigram = `${words[i]} ${words[i + 1]} ${words[i + 2]}`;
        phraseFrequency.set(trigram, (phraseFrequency.get(trigram) || 0) + 1);
      }
    });

    // Filter phrases that occur frequently enough
    const commonPhrases: string[] = [];
    phraseFrequency.forEach((count, phrase) => {
      if (count >= minOccurrences) {
        commonPhrases.push(phrase);
      }
    });

    this.userProfile.commonPhrases = commonPhrases;
    return commonPhrases;
  }

  /**
   * Get vocabulary boost list for STT context
   */
  getVocabularyBoost(): string[] {
    const boostList: string[] = [];

    // Add user's common vocabulary
    if (this.userProfile.personalLM) {
      // Sort by frequency and take top 100
      const sorted = Array.from(this.userProfile.personalLM.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 100);

      boostList.push(...sorted.map(([word]) => word));
    }

    // Add common phrases
    boostList.push(...this.userProfile.commonPhrases.slice(0, 50));

    return boostList;
  }

  /**
   * Get accent profile
   */
  getAccentProfile(accentId: string): AccentProfile | null {
    const profile = ACCENT_PROFILES[accentId];
    if (!profile) return null;

    return {
      ...profile,
      confidence: this.accentConfidenceScores.get(accentId) || 0,
    };
  }

  /**
   * Get detected accent with confidence
   */
  getDetectedAccent(): { accent: string | null; confidence: number } {
    return {
      accent: this.detectedAccent,
      confidence: this.detectedAccent
        ? this.accentConfidenceScores.get(this.detectedAccent) || 0
        : 0,
    };
  }

  /**
   * Update user profile
   */
  updateUserProfile(updates: Partial<UserProfile>): void {
    this.userProfile = { ...this.userProfile, ...updates };
  }

  /**
   * Get user profile
   */
  getUserProfile(): UserProfile {
    return { ...this.userProfile };
  }

  /**
   * Reset accent detection
   */
  resetAccentDetection(): void {
    this.detectedAccent = null;
    this.accentConfidenceScores.clear();
  }
}
