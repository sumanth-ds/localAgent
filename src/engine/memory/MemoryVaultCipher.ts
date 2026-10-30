import CryptoJS from 'crypto-js';

export interface EncryptedVaultPayload {
  version: 1;
  iv: string;
  ciphertext: string;
  mac: string;
}

/** AES-256-CBC with encrypt-then-HMAC-SHA256 authentication using independent random keys. */
export function encryptVaultPayload(plaintext: string, keyHex: string, ivBytes: Uint8Array): EncryptedVaultPayload {
  assertKey(keyHex);
  if (ivBytes.length !== 16) throw new Error('AES-CBC requires a 16-byte IV.');
  const version = 1 as const;
  const iv = CryptoJS.enc.Base64.stringify(toWordArray(ivBytes));
  const ciphertext = CryptoJS.AES.encrypt(plaintext, CryptoJS.enc.Hex.parse(keyHex.slice(0, 64)), {
    iv: toWordArray(ivBytes), mode: CryptoJS.mode.CBC, padding: CryptoJS.pad.Pkcs7,
  }).ciphertext.toString(CryptoJS.enc.Base64);
  const mac = CryptoJS.HmacSHA256(`${version}:${iv}:${ciphertext}`, CryptoJS.enc.Hex.parse(keyHex.slice(64))).toString();
  return { version, iv, ciphertext, mac };
}

export function decryptVaultPayload(encrypted: EncryptedVaultPayload, keyHex: string): string {
  assertKey(keyHex);
  if (encrypted.version !== 1) throw new Error('Unsupported memory vault version.');
  const expectedMac = CryptoJS.HmacSHA256(`${encrypted.version}:${encrypted.iv}:${encrypted.ciphertext}`, CryptoJS.enc.Hex.parse(keyHex.slice(64))).toString();
  if (!constantTimeEqual(expectedMac, encrypted.mac)) throw new Error('Memory vault authentication failed.');
  const plaintext = CryptoJS.AES.decrypt(encrypted.ciphertext, CryptoJS.enc.Hex.parse(keyHex.slice(0, 64)), {
    iv: CryptoJS.enc.Base64.parse(encrypted.iv), mode: CryptoJS.mode.CBC, padding: CryptoJS.pad.Pkcs7,
  }).toString(CryptoJS.enc.Utf8);
  if (!plaintext) throw new Error('Memory vault could not be decrypted.');
  return plaintext;
}

function assertKey(keyHex: string) {
  if (!/^[0-9a-f]{128}$/i.test(keyHex)) throw new Error('Memory vault key must contain 512 random bits.');
}

function toWordArray(bytes: Uint8Array): CryptoJS.lib.WordArray {
  const words: number[] = [];
  for (let i = 0; i < bytes.length; i += 1) words[i >>> 2] = (words[i >>> 2] || 0) | (bytes[i] << (24 - (i % 4) * 8));
  return CryptoJS.lib.WordArray.create(words, bytes.length);
}

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let i = 0; i < left.length; i += 1) difference |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return difference === 0;
}
