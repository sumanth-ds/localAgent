import ExpoAgentTools from '../../../modules/expo-agent-tools/src';
import { PermissionsAndroid, Platform } from 'react-native';
import type { ContactCandidate } from '../../types/agentControl';
import { ContactAliasStore } from './ContactAliasStore';

export interface ContactPhoneOption {
  number: string;
  type?: string;
  label?: string;
  isPrimary?: boolean;
  isSuperPrimary?: boolean;
}

export interface Contact {
  id?: string;
  contactId?: number;
  lookupKey?: string;
  name: string;
  phone: string;
  phoneType?: string;
  phoneLabel?: string;
  phones?: ContactPhoneOption[];
  nicknames?: string[];
  relationships?: string[];
  email?: string;
  matchType: 'exact' | 'partial' | 'call_history' | 'fuzzy';
  matchScore: number;
  priorScore: number;
  matchConfidence: number;
  lastContacted?: number;
  callCount?: number;
}

export type ContactResolutionDecision = 'NOT_FOUND' | 'DIRECT_CALL' | 'DISAMBIGUATE';

export interface ActionContactResolutionResult {
  status: 'resolved' | 'ambiguous' | 'not_found' | 'permission_denied' | 'error';
  decision?: ContactResolutionDecision;
  candidate?: ContactCandidate;
  candidates: ContactCandidate[];
  message?: string;
  errorCode?: string;
}

export const DIRECT_CALL_MIN_SCORE = 0.88;
export const DIRECT_CALL_MIN_MARGIN = 0.10;
export const DISAMBIGUATE_MIN_SCORE = 0.72;
export const MATCH_SCORE_WEIGHT = 0.85;
export const PRIOR_SCORE_WEIGHT = 0.15;

export function normalizeContactQuery(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function indianPhoneticNormalize(value: string): string {
  const norm = normalizeContactQuery(value);
  if (!norm) return '';
  return norm
    .replace(/ph/g, 'f')
    .replace(/kh/g, 'k')
    .replace(/gh/g, 'g')
    .replace(/jh/g, 'j')
    .replace(/th/g, 't')
    .replace(/dh/g, 'd')
    .replace(/bh/g, 'b')
    .replace(/sh/g, 's')
    .replace(/c(?=[iey])/g, 's')
    .replace(/ch/g, 'c')
    .replace(/c/g, 'k')
    .replace(/q/g, 'k')
    .replace(/x/g, 'ks')
    .replace(/aa/g, 'a')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/ou/g, 'u')
    .replace(/y/g, 'i')
    .replace(/w/g, 'v')
    .replace(/(?<=\S)h/g, '')
    .replace(/([a-z])\1+/g, '$1')
    .replace(/\s+/g, '')
    .trim();
}

export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const dp: number[][] = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (__, j) => (i === 0 ? j : j === 0 ? i : 0))
  );
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[a.length][b.length];
}

export function computeNameMatchScore(
  candidateName: string,
  rawQuery: string,
  aliases: string[] = []
): { matchScore: number; matchType: Contact['matchType'] } {
  const qNorm = normalizeContactQuery(rawQuery).replace(/^(?:my|to)\s+/, '').trim();
  if (!qNorm) return { matchScore: 0, matchType: 'partial' };

  const candidates = [candidateName, ...aliases].filter((v) => v && v.trim().length > 0);
  let bestScore = 0;
  let bestType: Contact['matchType'] = 'partial';

  for (let idx = 0; idx < candidates.length; idx++) {
    const isAlias = idx > 0;
    const target = normalizeContactQuery(candidates[idx]);
    if (!target) continue;

    let score = 0;
    let type: Contact['matchType'] = 'partial';

    if (target === qNorm) {
      score = 1.0;
      type = 'exact';
    } else if (target.replace(/\s+/g, '') === qNorm.replace(/\s+/g, '')) {
      score = 0.97;
      type = 'exact';
    } else {
      const qPhone = indianPhoneticNormalize(qNorm);
      const tPhone = indianPhoneticNormalize(target);
      if (qPhone && tPhone === qPhone) {
        score = 0.94;
        type = 'fuzzy';
      } else {
        const qTokens = qNorm.split(' ').filter(Boolean);
        const tTokens = target.split(' ').filter(Boolean);
        if (qTokens.length === 1) {
          if (tTokens[0] === qNorm) {
            score = 0.9;
            type = 'partial';
          } else if (tTokens[0] && indianPhoneticNormalize(tTokens[0]) === qPhone) {
            score = 0.87;
            type = 'fuzzy';
          } else if (tTokens.includes(qNorm)) {
            score = 0.84;
            type = 'partial';
          } else if (tTokens.some((t) => indianPhoneticNormalize(t) === qPhone)) {
            score = 0.8;
            type = 'fuzzy';
          } else if (tTokens[0]?.startsWith(qNorm)) {
            score = 0.78;
            type = 'partial';
          } else {
            let bestTokSim = 0;
            for (const tok of tTokens) {
              const maxLen = Math.max(tok.length, qNorm.length);
              const editSim = maxLen > 0 ? 1 - levenshteinDistance(tok, qNorm) / maxLen : 0;
              const tokPhone = indianPhoneticNormalize(tok);
              const phoneMax = Math.max(tokPhone.length, qPhone.length);
              const phoneSim =
                phoneMax > 0 ? 1 - levenshteinDistance(tokPhone, qPhone) / phoneMax : 0;
              bestTokSim = Math.max(bestTokSim, editSim, phoneSim * 0.96);
            }
            if (bestTokSim >= 0.72) {
              score = bestTokSim * 0.92;
              type = 'fuzzy';
            } else if (target.includes(qNorm)) {
              score = 0.6;
              type = 'partial';
            }
          }
        } else {
          let sum = 0;
          for (const qt of qTokens) {
            const qtPhone = indianPhoneticNormalize(qt);
            let bestTok = 0;
            for (const nt of tTokens) {
              if (nt === qt) bestTok = Math.max(bestTok, 1.0);
              else if (qtPhone && indianPhoneticNormalize(nt) === qtPhone)
                bestTok = Math.max(bestTok, 0.94);
              else if (nt.startsWith(qt)) bestTok = Math.max(bestTok, 0.85);
              else {
                const maxLen = Math.max(nt.length, qt.length);
                const editSim = maxLen > 0 ? 1 - levenshteinDistance(nt, qt) / maxLen : 0;
                if (editSim >= 0.72) bestTok = Math.max(bestTok, editSim * 0.9);
              }
            }
            sum += bestTok;
          }
          const avg = sum / qTokens.length;
          if (avg >= 0.65) {
            score = avg;
            type = avg >= 0.98 ? 'exact' : 'fuzzy';
          }
        }
      }
    }

    if (isAlias && score > 0) {
      score *= 0.98;
    }

    if (score > bestScore) {
      bestScore = score;
      bestType = type;
    }
  }

  return { matchScore: Math.min(1, Math.max(0, bestScore)), matchType: bestType };
}

export function computeFinalContactScore(matchScore: number, priorScore: number): number {
  const m = Math.min(1, Math.max(0, matchScore));
  const p = Math.min(1, Math.max(0, priorScore));
  return Math.min(1, Math.max(0, MATCH_SCORE_WEIGHT * m + PRIOR_SCORE_WEIGHT * p));
}

export function rankContactsSafely<T extends { matchScore: number; matchConfidence: number }>(
  contacts: T[]
): T[] {
  return [...contacts].sort((a, b) => {
    const matchDiff = b.matchScore - a.matchScore;
    // Prevent a favorite/frequent contact from outranking a clearly better name match
    if (Math.abs(matchDiff) >= 0.05 - 1e-9) {
      return matchDiff;
    }
    if (b.matchConfidence !== a.matchConfidence) {
      return b.matchConfidence - a.matchConfidence;
    }
    return matchDiff;
  });
}

export function decideContactResolution(
  ranked: Array<{ matchScore: number; matchConfidence: number }>
): { decision: ContactResolutionDecision; topScore: number; margin: number } {
  if (ranked.length === 0) {
    return { decision: 'NOT_FOUND', topScore: 0, margin: 0 };
  }
  const top = ranked[0];
  const topScore = top.matchConfidence;
  if (topScore + 1e-9 < DISAMBIGUATE_MIN_SCORE) {
    return { decision: 'NOT_FOUND', topScore, margin: 0 };
  }

  const second = ranked[1];
  const margin = second ? topScore - second.matchConfidence : 1.0;

  if (topScore + 1e-9 >= DIRECT_CALL_MIN_SCORE && margin + 1e-9 >= DIRECT_CALL_MIN_MARGIN) {
    return { decision: 'DIRECT_CALL', topScore, margin };
  }

  return { decision: 'DISAMBIGUATE', topScore, margin };
}

export function maskPhoneNumber(phone: string): string {
  const trimmed = phone.trim();
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length <= 4) return trimmed;
  const last4 = digits.slice(-4);
  if (trimmed.startsWith('+') && digits.length > 10) {
    const ccLen = digits.length - 10;
    const cc = digits.slice(0, ccLen);
    return `+${cc} ••••••${last4}`;
  }
  return `••••••${last4}`;
}

export interface ContactResolutionResult {
  success: boolean;
  contacts: Contact[];
  bestMatch?: Contact;
  ambiguous: boolean;
  clarificationNeeded: boolean;
  clarificationQuestion?: string;
  error?: string;
}

export interface ContactResolutionOptions {
  requireExactMatch?: boolean;
  allowPartialMatches?: boolean;
  useCallHistory?: boolean;
  maxResults?: number;
  confidenceThreshold?: number;
}

export class ContactResolutionEngine {
  private static instance: ContactResolutionEngine | null = null;

  private constructor() {}

  static getInstance(): ContactResolutionEngine {
    if (!this.instance) {
      this.instance = new ContactResolutionEngine();
    }
    return this.instance;
  }

  async resolveContact(
    query: string,
    options: ContactResolutionOptions = {}
  ): Promise<ContactResolutionResult> {
    const {
      requireExactMatch = false,
      allowPartialMatches: _allowPartialMatches = true,
      useCallHistory: _useCallHistory = true,
      maxResults = 10,
      confidenceThreshold = DISAMBIGUATE_MIN_SCORE,
    } = options;

    // Request permissions if needed
    if (Platform.OS === 'android') {
      try {
        await PermissionsAndroid.requestMultiple([
          PermissionsAndroid.PERMISSIONS.READ_CONTACTS,
        ]);
      } catch (e) {
        console.warn('[ContactResolution] Permission request error:', e);
      }
    }

    // Use native smart contact search
    if (ExpoAgentTools) {
      try {
        const res = await ExpoAgentTools.executeTool('search_smart_contact', JSON.stringify({ query }));
        const parsed = typeof res === 'string' ? JSON.parse(res) : res;

        if (parsed.status === 'success' && parsed.contacts && parsed.contacts.length > 0) {
          const contacts = this.convertNativeContacts(parsed.contacts, query);
          
          // Apply filters and confidence thresholds
          const filteredContacts = contacts.filter(contact => 
            contact.matchConfidence >= confidenceThreshold
          );

          if (filteredContacts.length === 0) {
            return {
              success: false,
              contacts: [],
              ambiguous: false,
              clarificationNeeded: true,
              clarificationQuestion: `No contact found for "${query}". Would you like to search differently?`,
              error: 'NO_MATCH_FOUND',
            };
          }

          // Check for exact matches if required
          if (requireExactMatch) {
            const exactMatches = filteredContacts.filter(c => c.matchType === 'exact');
            if (exactMatches.length === 0) {
              return {
                success: false,
                contacts: filteredContacts,
                ambiguous: false,
                clarificationNeeded: true,
                clarificationQuestion: `No exact match found for "${query}". Found similar contacts.`,
                error: 'NO_EXACT_MATCH',
              };
            }
          }

          // Rank safely (prevent prior from overriding clearly better name match) and apply 3-way decision
          const sortedContacts = rankContactsSafely(filteredContacts);
          const bestMatch = sortedContacts[0];
          const { decision } = decideContactResolution(sortedContacts);
          const ambiguous = decision === 'DISAMBIGUATE';

          if (ambiguous && !requireExactMatch) {
            return {
              success: true,
              contacts: sortedContacts.slice(0, maxResults),
              bestMatch,
              ambiguous: true,
              clarificationNeeded: true,
              clarificationQuestion: this.generateClarificationQuestion(sortedContacts, query),
            };
          }

          return {
            success: true,
            contacts: sortedContacts.slice(0, maxResults),
            bestMatch,
            ambiguous: false,
            clarificationNeeded: false,
          };
        }
      } catch (error: unknown) {
        console.error('[ContactResolution] Native tool error:', error);
        return {
          success: false,
          contacts: [],
          ambiguous: false,
          clarificationNeeded: false,
          error: `Contact search failed: ${error instanceof Error ? error.message : String(error)}`,
        };
      }
    }

    return {
      success: false,
      contacts: [],
      ambiguous: false,
      clarificationNeeded: false,
      error: 'Native tools not available',
    };
  }

  async resolvePhoneNumber(
    query: string,
    options?: ContactResolutionOptions
  ): Promise<{
    phoneNumber?: string;
    contactName?: string;
    success: boolean;
    error?: string;
  }> {
    const result = await this.resolveContact(query, options);
    
    if (!result.success || !result.bestMatch) {
      return {
        success: false,
        error: result.error || 'No contact found',
      };
    }

    if (result.ambiguous) {
      return {
        success: false,
        error: result.clarificationQuestion || `More than one contact matches “${query}”.`,
      };
    }

    return {
      phoneNumber: result.bestMatch.phone,
      contactName: result.bestMatch.name,
      success: true,
    };
  }

  async disambiguateContacts(
    contacts: Contact[],
    query: string
  ): Promise<{
    selectedContact?: Contact;
    clarificationQuestion: string;
  }> {
    if (contacts.length === 0) {
      return {
        clarificationQuestion: `No contacts found for "${query}".`,
      };
    }

    if (contacts.length === 1) {
      return {
        selectedContact: contacts[0],
        clarificationQuestion: `Found ${contacts[0].name}. Is this correct?`,
      };
    }

    const question = this.generateClarificationQuestion(contacts, query);
    return {
      clarificationQuestion: question,
    };
  }

  private convertNativeContacts(nativeContacts: Array<Record<string, unknown>>, query: string): Contact[] {
    const queryLower = query.trim().toLowerCase();
    const seenPhones = new Set<string>();
    const results: Contact[] = [];

    for (let index = 0; index < nativeContacts.length; index++) {
      const nativeContact = nativeContacts[index] || {};
      const name = typeof nativeContact.name === 'string' ? nativeContact.name : 'Unknown';
      const phone = typeof nativeContact.phone === 'string' ? nativeContact.phone : '';
      const digits = phone.replace(/[^\d]/g, '');
      const dedupeKey = digits.length >= 10 ? digits.slice(-10) : digits;
      if (dedupeKey && seenPhones.has(dedupeKey)) {
        continue;
      }
      if (dedupeKey) {
        seenPhones.add(dedupeKey);
      }

      const rawType = typeof nativeContact.matchType === 'string' ? nativeContact.matchType : 'partial';
      const nameLower = name.trim().toLowerCase();

      const nicknames = Array.isArray(nativeContact.nicknames)
        ? nativeContact.nicknames.filter((v): v is string => typeof v === 'string')
        : [];
      const relationships = Array.isArray(nativeContact.relationships)
        ? nativeContact.relationships.filter((v): v is string => typeof v === 'string')
        : [];
      const phones: ContactPhoneOption[] = Array.isArray(nativeContact.phones)
        ? nativeContact.phones
            .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
            .map((p) => ({
              number: typeof p.number === 'string' ? p.number : '',
              type: typeof p.type === 'string' ? p.type : undefined,
              label: typeof p.label === 'string' ? p.label : undefined,
              isPrimary: Boolean(p.isPrimary),
              isSuperPrimary: Boolean(p.isSuperPrimary),
            }))
            .filter((p) => Boolean(p.number.trim()))
        : phone.trim()
          ? [
              {
                number: phone,
                type: typeof nativeContact.phoneType === 'string' ? nativeContact.phoneType : undefined,
                label: typeof nativeContact.phoneLabel === 'string' ? nativeContact.phoneLabel : undefined,
              },
            ]
          : [];

      const storedAlias = ContactAliasStore.getInstance().getAlias(queryLower);
      const aliasMatchesThisContact =
        storedAlias !== null &&
        ((typeof nativeContact.contactId === 'number' &&
          storedAlias.contactId === nativeContact.contactId) ||
          storedAlias.contactName.toLowerCase() === nameLower);
      const aliasList = [
        ...nicknames,
        ...relationships,
        ...(aliasMatchesThisContact && storedAlias ? [storedAlias.alias] : []),
      ];

      const computed = computeNameMatchScore(name, query, aliasList);
      const nativeMatchScore =
        typeof nativeContact.matchScore === 'number'
          ? Math.min(1.0, Math.max(0, nativeContact.matchScore))
          : undefined;
      const nativePriorScore =
        typeof nativeContact.priorScore === 'number'
          ? Math.min(1.0, Math.max(0, nativeContact.priorScore))
          : undefined;

      let matchType: Contact['matchType'] = computed.matchType;
      if (rawType === 'exact' || nameLower === queryLower || aliasMatchesThisContact) {
        matchType = 'exact';
      } else if (rawType === 'fuzzy' || rawType === 'phonetic' || rawType === 'phonetic_token') {
        matchType = 'fuzzy';
      } else if (rawType === 'call_history') {
        matchType = 'call_history';
      }

      let matchScore =
        nativeMatchScore !== undefined
          ? Math.max(nativeMatchScore, computed.matchScore)
          : computed.matchScore;
      if (aliasMatchesThisContact) {
        matchScore = Math.max(matchScore, 0.98);
      }

      let priorScore = nativePriorScore ?? 0.25;
      let confidence: number;
      if (
        nativeMatchScore === undefined &&
        typeof nativeContact.score === 'number' &&
        nativeContact.score > 0
      ) {
        confidence = Math.min(1.0, Math.max(0.1, nativeContact.score / 1000));
        matchScore = Math.max(matchScore, confidence);
        priorScore = 0;
      } else {
        confidence = computeFinalContactScore(matchScore, priorScore);
      }

      results.push({
        id:
          typeof nativeContact.contactId === 'number'
            ? `${nativeContact.contactId}-${dedupeKey || index}`
            : `${name}-${dedupeKey || index}`,
        contactId:
          typeof nativeContact.contactId === 'number' ? nativeContact.contactId : undefined,
        lookupKey:
          typeof nativeContact.lookupKey === 'string' && nativeContact.lookupKey
            ? nativeContact.lookupKey
            : undefined,
        name,
        phone,
        phoneType:
          typeof nativeContact.phoneType === 'string' && nativeContact.phoneType
            ? nativeContact.phoneType
            : undefined,
        phoneLabel:
          typeof nativeContact.phoneLabel === 'string' && nativeContact.phoneLabel
            ? nativeContact.phoneLabel
            : undefined,
        phones,
        nicknames,
        relationships,
        matchType,
        matchScore,
        priorScore,
        matchConfidence: Math.min(confidence, 1.0),
      });
    }

    return results;
  }

  private selectBestMatch(contacts: Contact[], _query: string): Contact {
    // Prioritize: exact match → highest confidence → most recent (if available) → first in list
    const exactMatches = contacts.filter(c => c.matchType === 'exact');
    if (exactMatches.length > 0) {
      return exactMatches.reduce((best, current) => 
        current.matchConfidence > best.matchConfidence ? current : best
      );
    }

    // Otherwise, use confidence-based selection
    return contacts.reduce((best, current) => 
      current.matchConfidence > best.matchConfidence ? current : best
    );
  }

  private generateClarificationQuestion(contacts: Contact[], query: string): string {
    if (contacts.length === 0) {
      return `No contacts found for "${query}".`;
    }

    if (contacts.length === 1) {
      return `Found ${contacts[0].name}. Is this correct?`;
    }

    if (contacts.length <= 3) {
      const names = contacts.map(c => c.name).join(', ');
      return `I found ${contacts.length} contacts: ${names}. Which one do you mean?`;
    }

    const topNames = contacts.slice(0, 3).map(c => c.name).join(', ');
    return `I found ${contacts.length} contacts including ${topNames}. Which one do you mean?`;
  }

  async validatePhoneNumber(phoneNumber: string): Promise<{
    isValid: boolean;
    formatted?: string;
    error?: string;
  }> {
    // Clean the phone number
    const cleanNumber = phoneNumber.replace(/[^\d+*#]/g, '');
    
    if (cleanNumber.length < 3) {
      return {
        isValid: false,
        error: 'Phone number too short',
      };
    }

    // Basic validation (can be enhanced for specific regions)
    const hasPlus = cleanNumber.startsWith('+');
    const digitsOnly = cleanNumber.replace(/[^\d]/g, '');
    
    if (digitsOnly.length < 7) {
      return {
        isValid: false,
        error: 'Phone number appears incomplete',
      };
    }

    // Format suggestion (simplified)
    let formatted = cleanNumber;
    if (!hasPlus && digitsOnly.length >= 10) {
      // Add country code for 10-digit numbers (India-specific)
      if (digitsOnly.length === 10) {
        formatted = `+91${digitsOnly}`;
      }
    }

    return {
      isValid: true,
      formatted,
    };
  }

  /**
   * Strict contact resolution for action handlers (Call, View Contact, SMS, WhatsApp, Telegram).
   * Enforces calibrated scoring, gap-free 3-way confidence thresholds, and safe multi-number selection.
   */
  async resolveForAction(
    query: string,
    options: { requirePhone?: boolean; maxResults?: number; phoneTypeHint?: string } = {}
  ): Promise<ActionContactResolutionResult> {
    const { requirePhone = true, maxResults = 8, phoneTypeHint } = options;
    const trimmed = query.trim();
    if (!trimmed) {
      return {
        status: 'not_found',
        decision: 'NOT_FOUND',
        candidates: [],
        message: 'No contact name provided.',
        errorCode: 'NO_QUERY',
      };
    }

    if (Platform.OS === 'android') {
      try {
        const perm = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.READ_CONTACTS
        );
        if (perm !== PermissionsAndroid.RESULTS.GRANTED) {
          return {
            status: 'permission_denied',
            candidates: [],
            message: 'Allow Contacts access to look up that person.',
            errorCode: 'CONTACTS_PERMISSION_DENIED',
          };
        }
      } catch (e) {
        console.warn('[ContactResolution] Permission request error:', e);
      }
    }

    if (!ExpoAgentTools || typeof ExpoAgentTools.executeTool !== 'function') {
      return {
        status: 'error',
        candidates: [],
        message: 'Contact lookup is unavailable on this device.',
        errorCode: 'NATIVE_UNAVAILABLE',
      };
    }

    try {
      const aliasRecord = ContactAliasStore.getInstance().getAlias(trimmed);
      const nativeQuery = aliasRecord ? aliasRecord.contactName : trimmed;

      const res = await ExpoAgentTools.executeTool(
        'search_smart_contact',
        JSON.stringify({ query: nativeQuery })
      );
      const parsed = typeof res === 'string' ? JSON.parse(res) : res;
      if (parsed?.status === 'error') {
        const msg = typeof parsed.message === 'string' ? parsed.message : 'Contact lookup failed.';
        const isPerm = /permission/i.test(msg);
        return {
          status: isPerm ? 'permission_denied' : 'error',
          candidates: [],
          message: msg,
          errorCode: isPerm ? 'CONTACTS_PERMISSION_DENIED' : 'CONTACT_LOOKUP_FAILED',
        };
      }

      const rawContacts: Array<Record<string, unknown>> = Array.isArray(parsed?.contacts)
        ? parsed.contacts
        : [];
      const converted = rankContactsSafely(
        this.convertNativeContacts(rawContacts, trimmed).filter(
          (c) => !requirePhone || Boolean(c.phone && c.phone.trim()) || Boolean(c.phones?.length)
        )
      ).slice(0, maxResults);

      const { decision } = decideContactResolution(converted);

      if (decision === 'NOT_FOUND' || converted.length === 0) {
        return {
          status: 'not_found',
          decision: 'NOT_FOUND',
          candidates: [],
          message: `I couldn't find “${trimmed}” in your contacts.`,
          errorCode: 'CONTACT_NOT_FOUND',
        };
      }

      const toCandidate = (
        c: Contact,
        idx: number,
        phoneOption?: ContactPhoneOption
      ): ContactCandidate => {
        const number = phoneOption?.number ?? c.phone;
        return {
          id: phoneOption ? `${c.id || c.name}-${idx}-${number}` : c.id || `${c.name}-${idx}`,
          contactId: c.contactId,
          lookupKey: c.lookupKey,
          name: c.name,
          phone: number,
          maskedPhone: maskPhoneNumber(number),
          phoneType: phoneOption?.type ?? c.phoneType,
          phoneLabel: phoneOption?.label ?? c.phoneLabel,
          matchType: c.matchType,
          matchScore: c.matchScore,
          priorScore: c.priorScore,
          score: c.matchConfidence,
        };
      };

      if (decision === 'DIRECT_CALL' || converted.length === 1) {
        const topContact = converted[0];
        if (!requirePhone) {
          const candidate = toCandidate(topContact, 0);
          return {
            status: 'resolved',
            decision: 'DIRECT_CALL',
            candidate,
            candidates: [candidate],
          };
        }

        const numberResolution = this.selectPhoneNumberForContact(topContact, phoneTypeHint);
        if (numberResolution.status === 'no_usable_number') {
          return {
            status: 'not_found',
            decision: 'NOT_FOUND',
            candidates: [],
            message: `No usable phone number is saved for ${topContact.name}.`,
            errorCode: 'NO_USABLE_NUMBER',
          };
        }
        if (numberResolution.status === 'ambiguous') {
          return {
            status: 'ambiguous',
            decision: 'DISAMBIGUATE',
            candidates: numberResolution.options.map((opt, idx) =>
              toCandidate(topContact, idx, opt)
            ),
            message: `${topContact.name} has multiple phone numbers. Which one would you like to use?`,
          };
        }

        const candidate = toCandidate(topContact, 0, numberResolution.selected);
        return {
          status: 'resolved',
          decision: 'DIRECT_CALL',
          candidate,
          candidates: [candidate],
        };
      }

      const candidates = converted.map((c, idx) => toCandidate(c, idx));
      return {
        status: 'ambiguous',
        decision: 'DISAMBIGUATE',
        candidates,
        message: `Found ${candidates.length} matches for “${trimmed}”. Please select one.`,
      };
    } catch (error: unknown) {
      return {
        status: 'error',
        candidates: [],
        message: `Contact search failed: ${error instanceof Error ? error.message : String(error)}`,
        errorCode: 'CONTACT_LOOKUP_FAILED',
      };
    }
  }

  /**
   * Selects a phone number from a resolved contact's available numbers without blindly
   * assuming a default mobile number exists.
   */
  selectPhoneNumberForContact(
    contact: Contact,
    phoneTypeHint?: string
  ):
    | { status: 'selected'; selected: ContactPhoneOption }
    | { status: 'ambiguous'; options: ContactPhoneOption[] }
    | { status: 'no_usable_number' } {
    const rawOptions: ContactPhoneOption[] =
      contact.phones && contact.phones.length > 0
        ? contact.phones
        : contact.phone && contact.phone.trim()
          ? [{ number: contact.phone, type: contact.phoneType, label: contact.phoneLabel }]
          : [];

    const usable = rawOptions.filter((opt) => opt.number.replace(/[^\d+*#]/g, '').length >= 3);
    if (usable.length === 0) {
      return { status: 'no_usable_number' };
    }
    if (usable.length === 1) {
      return { status: 'selected', selected: usable[0] };
    }

    const hint = phoneTypeHint?.trim().toLowerCase();
    if (hint) {
      const hinted = usable.filter((opt) => {
        const t = (opt.type || '').toLowerCase();
        const l = (opt.label || '').toLowerCase();
        return t.includes(hint) || l.includes(hint) || (hint === 'office' && t === 'work');
      });
      if (hinted.length === 1) {
        return { status: 'selected', selected: hinted[0] };
      }
      if (hinted.length > 1) {
        const primaryHinted = hinted.find((o) => o.isSuperPrimary || o.isPrimary);
        if (primaryHinted) return { status: 'selected', selected: primaryHinted };
        return { status: 'ambiguous', options: hinted };
      }
    }

    const superPrimary = usable.filter((opt) => opt.isSuperPrimary);
    if (superPrimary.length === 1) {
      return { status: 'selected', selected: superPrimary[0] };
    }

    const primary = usable.filter((opt) => opt.isPrimary);
    if (primary.length === 1) {
      return { status: 'selected', selected: primary[0] };
    }

    return { status: 'ambiguous', options: usable };
  }

  /**
   * Matches a spoken selection (ordinal, phone type, last digits, or name) against candidates.
   */
  matchSpokenSelection(utterance: string, candidates: ContactCandidate[]): ContactCandidate | null {
    if (!candidates || candidates.length === 0) return null;
    const lower = utterance.trim().toLowerCase();
    if (!lower) return null;

    const ordinalMap: Array<[RegExp, number]> = [
      [/\b(first|1st)\b/i, 0],
      [/\b(second|2nd)\b/i, 1],
      [/\b(third|3rd)\b/i, 2],
      [/\b(fourth|4th)\b/i, 3],
      [/\b(fifth|5th)\b/i, 4],
      [/\b(one)\b/i, 0],
      [/\b(two)\b/i, 1],
      [/\b(three)\b/i, 2],
      [/\b(four)\b/i, 3],
      [/\b(five)\b/i, 4],
      [/\b(last)\b/i, candidates.length - 1],
    ];
    for (const [pattern, idx] of ordinalMap) {
      if (pattern.test(lower) && idx >= 0 && idx < candidates.length) {
        return candidates[idx];
      }
    }

    const typeMatches = candidates.filter((c) => {
      const t = (c.phoneType || '').toLowerCase();
      const l = (c.phoneLabel || '').toLowerCase();
      return (t && lower.includes(t)) || (l && lower.includes(l)) || (lower.includes('office') && t === 'work');
    });
    if (typeMatches.length === 1) return typeMatches[0];

    const digits = lower.replace(/\D/g, '');
    if (digits.length >= 3) {
      const digitMatches = candidates.filter((c) => c.phone.replace(/\D/g, '').endsWith(digits));
      if (digitMatches.length === 1) return digitMatches[0];
    }

    const exactNameMatches = candidates.filter((c) => c.name.toLowerCase() === lower);
    if (exactNameMatches.length === 1) return exactNameMatches[0];

    const nameMatches = candidates.filter((c) => lower.includes(c.name.toLowerCase()));
    if (nameMatches.length === 1) return nameMatches[0];

    return null;
  }
}
