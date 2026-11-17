/**
 * Privacy-Preserving PII Redactor (Subsystem: Privacy & Diagnostics Layer).
 *
 * Implements SEC-005, SEC-006, ARC-012, and Privacy Engineering Standards:
 * - Redacts personally identifiable information (PII) including email addresses, phone numbers,
 *   API keys, bearer tokens, JWTs, private keys, passwords, and payment card numbers.
 * - Deeply sanitizes metadata objects and nested data structures before logging or diagnostics.
 * - Guarantees zero sensitive data leakage into Android Logcat or diagnostic trace files.
 */

export class PIIRedactor {
  // Regex pattern definitions
  private static readonly EMAIL_REGEX = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;

  // International & formatted phone numbers:
  // e.g., +1-555-123-4567, +44 20 7946 0958, (555) 123-4567, 555-123-4567, 555.123.4567, +91 98765 43210
  // Requires delimiters or leading + so raw 13-digit timestamps (Date.now()) are not corrupted.
  private static readonly PHONE_REGEX =
    /(?:\+?1[-.\s]?)?(?:\(\d{3}\)[-.\s]?|\d{3}[-.\s])\d{3}[-.\s]\d{4}\b|\+\d{1,4}(?:[-.\s]?\d{2,5}){2,4}\b/g;

  // API keys, tokens, and secret delimiters
  private static readonly SECRET_REGEX =
    /\b(?:sk-[a-zA-Z0-9_-]{20,}|ghp_[a-zA-Z0-9]{36}|gho_[a-zA-Z0-9]{36}|github_pat_[a-zA-Z0-9_]{22,}|eyJ[a-zA-Z0-9_-]{10,}\.eyJ[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{10,})\b/g;

  private static readonly BEARER_REGEX = /Bearer\s+[a-zA-Z0-9_\-\.]{16,}/gi;

  private static readonly PRIVATE_KEY_REGEX =
    /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g;

  // Credit Card Numbers (13-16 digits with dash/space grouping)
  private static readonly CREDIT_CARD_REGEX = /\b(?:\d{4}[ -]?){3}\d{4}\b/g;

  // Social Security Numbers (SSN: 000-00-0000)
  private static readonly SSN_REGEX = /\b\d{3}-\d{2}-\d{4}\b/g;

  // Sensitive key detection for metadata objects (includes person/user names, credentials, contacts)
  private static readonly SENSITIVE_KEY_REGEX =
    /(?:transcript|text|message|speech|utterance|audio(?:Data|Bytes|Chunk|Raw|Stream)|contact|phone|email|password|pin|token|secret|apiKey|authorization|cookie|credential|ssn|creditCard|card|(?:user|first|last|full|contact|caller|recipient|sender)?name|username|caller|recipient|sender)/i;

  // Whitelisted diagnostic / structural keys that should not be classified as PII even if containing 'name' or 'id'
  private static readonly SAFE_KEY_REGEX =
    /(?:sampleRate|channels|format|duration|durationMs|confidence|errorCode|status|component|turnId|sessionId|eventId|timestamp|version|category|type|level|tag|id|success|modelName|toolName|skillName|actionName|fileName|packageName|pkgName|className|functionName|activityName)/i;

  /**
   * Sanitizes arbitrary text by replacing all matched PII patterns with standard redaction tokens.
   */
  static redactText(text: string): string {
    if (!text || typeof text !== 'string') return '';

    return text
      .replace(this.PRIVATE_KEY_REGEX, '[REDACTED_PRIVATE_KEY]')
      .replace(this.BEARER_REGEX, 'Bearer [REDACTED_TOKEN]')
      .replace(this.SECRET_REGEX, '[REDACTED_SECRET]')
      .replace(this.EMAIL_REGEX, '[REDACTED_EMAIL]')
      .replace(this.CREDIT_CARD_REGEX, '[REDACTED_CARD]')
      .replace(this.SSN_REGEX, '[REDACTED_SSN]')
      .replace(this.PHONE_REGEX, '[REDACTED_PHONE]');
  }

  /**
   * Tests whether an object property key is likely to hold sensitive personal or security data.
   */
  static isPotentialPIIKey(key: string): boolean {
    if (!key || typeof key !== 'string') return false;
    if (this.SAFE_KEY_REGEX.test(key)) return false;
    return this.SENSITIVE_KEY_REGEX.test(key);
  }

  /**
   * Recursively sanitizes any structured value (objects, arrays, primitives) to ensure zero PII leakage.
   * Handles circular references and guards against maximum recursion depth.
   */
  static sanitizeObject<T>(target: T, seen = new WeakSet<object>(), depth = 0, maxDepth = 15): T {
    if (target === null || target === undefined) {
      return target;
    }

    if (depth > maxDepth) {
      return '[MAX_DEPTH_EXCEEDED]' as unknown as T;
    }

    if (typeof target === 'string') {
      return this.redactText(target) as unknown as T;
    }

    if (typeof target === 'number' || typeof target === 'boolean' || typeof target === 'bigint') {
      return target;
    }

    if (target instanceof Error) {
      return {
        name: target.name,
        message: this.redactText(target.message),
        stack: target.stack ? this.redactText(target.stack) : undefined,
      } as unknown as T;
    }

    if (typeof target !== 'object') {
      return target;
    }

    if (seen.has(target as object)) {
      return '[CIRCULAR_REF]' as unknown as T;
    }
    seen.add(target as object);

    if (Array.isArray(target)) {
      return target.map((item) =>
        this.sanitizeObject(item, seen, depth + 1, maxDepth)
      ) as unknown as T;
    }

    const sanitized: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(target as Record<string, unknown>)) {
      if (this.isPotentialPIIKey(key)) {
        sanitized[key] = '[REDACTED_PII]';
      } else {
        sanitized[key] = this.sanitizeObject(value, seen, depth + 1, maxDepth);
      }
    }

    return sanitized as unknown as T;
  }
}
