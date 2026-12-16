import { strFromU8, unzipSync } from 'fflate';
import * as FileSystem from 'expo-file-system/legacy';
import { extractText as extractPdfText, isAvailable as isPdfExtractionAvailable } from '@paul_sizon/expo-pdf-text-extract';
import ExpoAgentTools from '../../../modules/expo-agent-tools/src';

const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_EXTRACTED_CHARS = 12000;

const XML_ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&apos;': "'",
};

const decodeXml = (value: string) =>
  value.replace(/&(?:amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);/gi, (entity) => {
    const lower = entity.toLowerCase();
    if (lower in XML_ENTITIES) return XML_ENTITIES[lower];
    if (lower.startsWith('&#x')) return String.fromCodePoint(parseInt(lower.slice(3, -1), 16));
    if (lower.startsWith('&#')) return String.fromCodePoint(Number(lower.slice(2, -1)));
    return entity;
  });

function stripTagBlock(html: string, tagName: string): string {
  const openToken = `<${tagName}`;
  const closeToken = `</${tagName}`;
  let result = html;
  let lower = result.toLowerCase();
  let start = lower.indexOf(openToken);
  while (start !== -1) {
    const afterChar = lower[start + openToken.length];
    if (afterChar && !/[\s>/]/.test(afterChar)) {
      start = lower.indexOf(openToken, start + openToken.length);
      continue;
    }
    const closeIdx = lower.indexOf(closeToken, start + openToken.length);
    if (closeIdx === -1) {
      result = result.slice(0, start);
      break;
    }
    const closeEnd = lower.indexOf('>', closeIdx + closeToken.length);
    const endIdx = closeEnd === -1 ? closeIdx + closeToken.length : closeEnd + 1;
    result = `${result.slice(0, start)} ${result.slice(endIdx)}`;
    lower = result.toLowerCase();
    start = lower.indexOf(openToken);
  }
  return result;
}

const xmlText = (value: string) => decodeXml(value
  .replace(/<\/((?:w:)?p|(?:a:)?p|row|tr|table:table-row|text:p)>/gi, '\n')
  .replace(/<[^>]+>/g, ' ')
  .replace(/[\t ]+/g, ' ')
  .replace(/\n\s+/g, '\n')
  .trim());

const sortSlides = (paths: string[]) => paths.sort((a, b) => {
  const getNumber = (path: string) => Number(path.match(/slide(\d+)\.xml$/)?.[1] || 0);
  return getNumber(a) - getNumber(b);
});

function extractOffice(bytes: Uint8Array, extension: string): string {
  const files = unzipSync(bytes);
  const entries = Object.keys(files);
  let paths: string[] = [];

  if (extension === 'docx') paths = ['word/document.xml'];
  else if (extension === 'pptx') paths = sortSlides(entries.filter((path) => /^ppt\/slides\/slide\d+\.xml$/.test(path)));
  else if (extension === 'xlsx') paths = entries.filter((path) => /^xl\/worksheets\/sheet\d+\.xml$/.test(path)).sort();
  else if (extension === 'odt' || extension === 'ods' || extension === 'odp') paths = ['content.xml'];
  else if (extension === 'epub') paths = entries.filter((path) => /\.(xhtml|html)$/i.test(path)).sort();

  let parts: string[];
  if (extension === 'xlsx') {
    const sharedXml = files['xl/sharedStrings.xml'] ? strFromU8(files['xl/sharedStrings.xml']) : '';
    const sharedStrings = Array.from(sharedXml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g), (match) => xmlText(match[1]));
    parts = paths.flatMap((path) => {
      if (!files[path]) return [];
      const sheet = strFromU8(files[path]);
      const rows = Array.from(sheet.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g), (rowMatch) =>
        Array.from(rowMatch[1].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g), (cell) => {
          const value = cell[2].match(/<v>([\s\S]*?)<\/v>/)?.[1] || '';
          const type = cell[1].match(/\bt="([^"]+)"/)?.[1];
          if (type === 's') return sharedStrings[Number(value)] || '';
          if (type === 'inlineStr') return xmlText(cell[2]);
          return decodeXml(value);
        }).filter(Boolean).join('\t')
      );
      return rows;
    });
  } else {
    parts = paths.flatMap((path) => files[path] ? [xmlText(strFromU8(files[path]))] : []);
  }
  return parts.filter(Boolean).join('\n\n');
}

function decodeBase64(base64: string): Uint8Array {
  const binary = globalThis.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function extractPlainText(bytes: Uint8Array, extension: string): string {
  let text = strFromU8(bytes, false);
  if (extension === 'rtf') {
    text = text.replace(/\\'[\da-f]{2}/gi, ' ').replace(/\\[a-z]+-?\d* ?/gi, ' ')
      .replace(/[{}]/g, ' ').replace(/\\~/g, ' ').replace(/\\-/g, ' ');
  } else if (extension === 'html' || extension === 'htm' || extension === 'xml' || extension === 'xhtml') {
    text = xmlText(stripTagBlock(stripTagBlock(text, 'script'), 'style'));
  }
  return text.replace(/\r/g, '').replace(/[\t ]+\n/g, '\n').trim();
}

export async function extractDocumentText(uri: string, name: string, size?: number): Promise<string> {
  const fileInfo = await FileSystem.getInfoAsync(uri);
  if (!fileInfo.exists) throw new Error('The selected file is no longer available.');
  const fileSize = size ?? fileInfo.size;
  if (fileSize !== undefined && fileSize > MAX_FILE_BYTES) throw new Error('This file is over 20 MB. Choose a smaller document.');
  const extension = name.split('.').pop()?.toLowerCase() || '';
  if (extension === 'pdf') {
    let text = '';
    if (isPdfExtractionAvailable()) text = (await extractPdfText(uri)).trim();
    if (!text && ExpoAgentTools?.recognizePdfText) {
      const result = JSON.parse(await ExpoAgentTools.recognizePdfText(uri)) as {
        success: boolean; text?: string; message?: string; pageLimitReached?: boolean;
      };
      if (!result.success) throw new Error(result.message || 'Could not recognize text in this PDF.');
      text = result.text?.trim() || '';
      if (result.pageLimitReached) text += '\n\n[OCR stopped after the first 10 pages.]';
    }
    if (!text) {
      throw new Error(isPdfExtractionAvailable()
        ? 'This PDF contains no readable text and local OCR could not extract any.'
        : 'PDF reading needs the installed Android app build with local OCR enabled.');
    }
    return text.slice(0, MAX_EXTRACTED_CHARS);
  }

  if (['jpg', 'jpeg', 'png', 'webp', 'bmp', 'heic', 'heif'].includes(extension)) {
    if (!ExpoAgentTools?.recognizeText) throw new Error('Local image OCR requires the installed Android app build.');
    const result = JSON.parse(await ExpoAgentTools.recognizeText(uri)) as {
      success: boolean; text?: string; message?: string;
    };
    if (!result.success) throw new Error(result.message || 'Could not recognize text in this image.');
    const content = result.text?.trim() || '';
    if (!content) throw new Error('No readable text was found in this image.');
    return content.slice(0, MAX_EXTRACTED_CHARS);
  }

  const base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
  const bytes = decodeBase64(base64);
  if (bytes.byteLength > MAX_FILE_BYTES) throw new Error('This file is over 20 MB. Choose a smaller document.');
  const office = ['docx', 'pptx', 'xlsx', 'odt', 'ods', 'odp', 'epub'].includes(extension);
  const supportedText = ['txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'xml', 'html', 'htm', 'xhtml', 'rtf', 'log', 'yaml', 'yml', 'ini'].includes(extension);
  if (!office && !supportedText) throw new Error(`The .${extension || 'unknown'} format is not supported yet. Try PDF, Word, PowerPoint, Excel, OpenDocument, EPUB, or a text-based file.`);
  const content = office ? extractOffice(bytes, extension) : extractPlainText(bytes, extension);
  if (!content.trim()) throw new Error('No readable text was found in this file. It may be empty, encrypted, or image-only.');
  return content.slice(0, MAX_EXTRACTED_CHARS);
}

export const SUPPORTED_DOCUMENT_FORMATS = 'PDF (including scanned pages), JPG, PNG, WebP, BMP, HEIC, Word, PowerPoint, Excel, OpenDocument, EPUB, TXT, Markdown, CSV, TSV, JSON, HTML, XML, RTF, YAML, INI, and LOG';
