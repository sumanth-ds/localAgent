/**
 * Explicit user-defined contact aliases (e.g., "Mom", "Dad", "Office Manager").
 * Never infers relationships from contact names or phone numbers.
 */
export interface ContactAliasRecord {
  alias: string;
  normalizedAlias: string;
  contactId?: number;
  lookupKey?: string;
  contactName: string;
  phone?: string;
  updatedAt: number;
}

function normalizeAliasKey(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export class ContactAliasStore {
  private static instance: ContactAliasStore | null = null;
  private aliases = new Map<string, ContactAliasRecord>();

  private constructor() {}

  static getInstance(): ContactAliasStore {
    if (!this.instance) {
      this.instance = new ContactAliasStore();
    }
    return this.instance;
  }

  setAlias(
    alias: string,
    target: { contactId?: number; lookupKey?: string; contactName: string; phone?: string }
  ): ContactAliasRecord | null {
    const normalizedAlias = normalizeAliasKey(alias);
    if (!normalizedAlias || !target.contactName.trim()) return null;

    const record: ContactAliasRecord = {
      alias: alias.trim(),
      normalizedAlias,
      contactId: target.contactId,
      lookupKey: target.lookupKey,
      contactName: target.contactName.trim(),
      phone: target.phone?.trim() || undefined,
      updatedAt: Date.now(),
    };
    this.aliases.set(normalizedAlias, record);
    return record;
  }

  getAlias(query: string): ContactAliasRecord | null {
    const key = normalizeAliasKey(query);
    if (!key) return null;
    return this.aliases.get(key) ?? null;
  }

  removeAlias(alias: string): boolean {
    const key = normalizeAliasKey(alias);
    if (!key) return false;
    return this.aliases.delete(key);
  }

  getAllAliases(): ContactAliasRecord[] {
    return Array.from(this.aliases.values());
  }

  clear(): void {
    this.aliases.clear();
  }
}
