import ExpoAgentTools from '../../../modules/expo-agent-tools/src';
import { PermissionsAndroid, Platform } from 'react-native';

export interface Contact {
  id?: string;
  name: string;
  phone: string;
  email?: string;
  matchType: 'exact' | 'partial' | 'call_history' | 'fuzzy';
  matchConfidence: number;
  lastContacted?: number;
  callCount?: number;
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
        name,
        phone,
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
}
