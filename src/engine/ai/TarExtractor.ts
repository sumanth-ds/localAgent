import { gunzipSync, strFromU8 } from 'fflate';

export interface TarEntry {
  path: string;
  type: 'file' | 'directory';
  data: Uint8Array;
}

/**
 * Sanitizes a tar entry path to prevent Zip-Slip / directory traversal attacks.
 * Returns null if the entry is unsafe or empty.
 */
export function sanitizeTarEntryPath(rawPath: string): string | null {
  if (!rawPath || rawPath.startsWith('/') || rawPath.startsWith('\\')) {
    return null;
  }
  const normalized = rawPath.replace(/\\/g, '/').replace(/^\.\//, '');
  if (!normalized || normalized.includes('\0') || /^[a-zA-Z]:/.test(normalized)) {
    return null;
  }
  const segments = normalized.split('/').filter((seg) => seg.length > 0 && seg !== '.');
  if (segments.length === 0 || segments.some((seg) => seg === '..')) {
    return null;
  }
  return segments.join('/');
}

function parseOctal(bytes: Uint8Array, offset: number, length: number): number {
  const raw = strFromU8(bytes.subarray(offset, offset + length), true)
    .replace(/\0.*$/, '')
    .trim();
  if (!raw) return 0;
  const parsed = parseInt(raw, 8);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Decompresses a .tar.gz (or raw .tar) archive in memory and returns sanitized file/directory entries.
 */
export function extractTarGzEntries(archiveBytes: Uint8Array): TarEntry[] {
  if (archiveBytes.byteLength === 0) {
    return [];
  }

  const isGzip = archiveBytes.length >= 2 && archiveBytes[0] === 0x1f && archiveBytes[1] === 0x8b;
  const tarBytes = isGzip ? gunzipSync(archiveBytes) : archiveBytes;

  const entries: TarEntry[] = [];
  let offset = 0;

  while (offset + 512 <= tarBytes.length) {
    const header = tarBytes.subarray(offset, offset + 512);
    const isZeroBlock = header.every((b) => b === 0);
    if (isZeroBlock) {
      break;
    }

    const namePart = strFromU8(header.subarray(0, 100), true).replace(/\0.*$/, '');
    const prefixPart = strFromU8(header.subarray(345, 500), true).replace(/\0.*$/, '');
    const fullPath = prefixPart ? `${prefixPart}/${namePart}` : namePart;

    const size = parseOctal(header, 124, 12);
    const typeFlag = String.fromCharCode(header[156] || 48);

    offset += 512;

    const safePath = sanitizeTarEntryPath(fullPath);
    if (typeFlag === '5') {
      if (safePath) {
        entries.push({ path: safePath, type: 'directory', data: new Uint8Array(0) });
      }
    } else if (typeFlag === '0' || typeFlag === '\0') {
      const dataEnd = Math.min(offset + size, tarBytes.length);
      if (safePath) {
        entries.push({
          path: safePath,
          type: 'file',
          data: tarBytes.slice(offset, dataEnd),
        });
      }
    }

    const paddedSize = Math.ceil(size / 512) * 512;
    offset += paddedSize;
  }

  return entries;
}
