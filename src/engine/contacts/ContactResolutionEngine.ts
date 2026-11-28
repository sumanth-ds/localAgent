import ExpoAgentTools from '../../../modules/expo-agent-tools/src';
import { PermissionsAndroid, Platform } from 'react-native';
import type { ContactCandidate } from '../../types/agentControl';

export interface Contact {
  id?: string;
  contactId?: number;
  lookupKey?: string;
  name: string;
  phone: string;
  phoneType?: string;
  phoneLabel?: string;
  email?: string;
  matchType: 'exact' | 'partial' | 'call_history' | 'fuzzy';
  matchConfidence: number;
  lastContacted?: number;
  callCount?: number;
}

export interface ActionContactResolutionResult {
  status: 'resolved' | 'ambiguous' | 'not_found' | 'permission_denied' | 'error';
  candidate?: ContactCandidate;
  candidates: ContactCandidate[];
  message?: string;
  errorCode?: string;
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
      confidenceThreshold = 0.7,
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

          // Determine if ambiguous:
          // Do not flag as ambiguous when there is a single exact match or a clear dominant top match.
          const sortedContacts = [...filteredContacts].sort(
            (a, b) => b.matchConfidence - a.matchConfidence
          );
          const bestMatch = this.selectBestMatch(sortedContacts, query);
          const exactMatches = sortedContacts.filter(c => c.matchType === 'exact');
          const hasClearLead =
            sortedContacts.length > 1 &&
            sortedContacts[0].matchConfidence - sortedContacts[1].matchConfidence >= 0.15;
          const ambiguous =
            sortedContacts.length > 1 && exactMatches.length !== 1 && !hasClearLead;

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

      let matchType: Contact['matchType'] = 'partial';
      if (rawType === 'exact' || nameLower === queryLower) {
        matchType = 'exact';
      } else if (rawType === 'fuzzy' || rawType === 'phonetic' || rawType === 'phonetic_token') {
        matchType = 'fuzzy';
      } else if (rawType === 'call_history') {
        matchType = 'call_history';
      }

      let confidence: number;
      if (typeof nativeContact.score === 'number' && nativeContact.score > 0) {
        confidence = Math.min(1.0, Math.max(0.1, nativeContact.score / 1000));
      } else {
        confidence = 0.8;
        if (matchType === 'exact') confidence = 0.95;
        if (index === 0) confidence += 0.1;
        if (nameLower === queryLower) confidence = 1.0;
        else if (queryLower && nameLower.includes(queryLower)) confidence += 0.1;
      }

      if (nameLower === queryLower) {
        confidence = 1.0;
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
        matchType,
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
   * Never blindly selects matches[0] when multiple contacts or multiple phone numbers match.
   */
  async resolveForAction(
    query: string,
    options: { requirePhone?: boolean; maxResults?: number } = {}
  ): Promise<ActionContactResolutionResult> {
    const { requirePhone = true, maxResults = 8 } = options;
    const trimmed = query.trim();
    if (!trimmed) {
      return {
        status: 'not_found',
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
      const res = await ExpoAgentTools.executeTool(
        'search_smart_contact',
        JSON.stringify({ query: trimmed })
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
      const converted = this.convertNativeContacts(rawContacts, trimmed)
        .filter((c) => !requirePhone || Boolean(c.phone && c.phone.trim()))
        .slice(0, maxResults);

      if (converted.length === 0) {
        return {
          status: 'not_found',
          candidates: [],
          message: `I couldn't find “${trimmed}” in your contacts.`,
          errorCode: 'CONTACT_NOT_FOUND',
        };
      }

      const candidates: ContactCandidate[] = converted.map((c, idx) => ({
        id: c.id || `${c.name}-${idx}`,
        contactId: c.contactId,
        lookupKey: c.lookupKey,
        name: c.name,
        phone: c.phone,
        maskedPhone: maskPhoneNumber(c.phone),
        phoneType: c.phoneType,
        phoneLabel: c.phoneLabel,
        matchType: c.matchType,
      }));

      if (candidates.length === 1) {
        return {
          status: 'resolved',
          candidate: candidates[0],
          candidates,
        };
      }

      return {
        status: 'ambiguous',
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
