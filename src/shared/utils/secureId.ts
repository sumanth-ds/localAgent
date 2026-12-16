let fallbackCounter = 0;

/**
 * Generates a collision-resistant identifier using WebCrypto when available,
 * falling back to a monotonic timestamp+counter (never Math.random()).
 */
export function generateSecureId(prefix?: string): string {
  let token: string;
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    token = globalThis.crypto.randomUUID();
  } else if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const bytes = new Uint8Array(8);
    globalThis.crypto.getRandomValues(bytes);
    token = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  } else {
    fallbackCounter = (fallbackCounter + 1) & 0xffffff;
    token = `${Date.now().toString(36)}-${fallbackCounter.toString(36)}`;
  }
  return prefix ? `${prefix}-${token}` : token;
}
