import { strFromU8, unzipSync } from 'fflate';
import * as FileSystem from 'expo-file-system/legacy';
import { extractText as extractPdfText, isAvailable as isPdfExtractionAvailable } from '@paul_sizon/expo-pdf-text-extract';

const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_EXTRACTED_CHARS = 12000;

const decodeXml = (value: string) => value
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));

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
    text = xmlText(text.replace(/<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>/gi, ' '));
  }
  return text.replace(/\r/g, '').replace(/[\t ]+\n/g, '\n').trim();
}

export async function extractDocumentText(uri: string, name: string, size?: number): Promise<string> {
  if (size && size > MAX_FILE_BYTES) throw new Error('This file is over 20 MB. Choose a smaller document.');
  const extension = name.split('.').pop()?.toLowerCase() || '';
  if (extension === 'pdf') {
    if (!isPdfExtractionAvailable()) throw new Error('PDF reading needs the installed app build. Please update or reinstall the app, then try again.');
    const text = (await extractPdfText(uri)).trim();
    if (!text) throw new Error('This PDF has no selectable text. Scanned or image-only PDFs need OCR, which is not enabled yet.');
    return text.slice(0, MAX_EXTRACTED_CHARS);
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

export const SUPPORTED_DOCUMENT_FORMATS = 'PDF, Word, PowerPoint, Excel, OpenDocument, EPUB, TXT, Markdown, CSV, TSV, JSON, HTML, XML, RTF, YAML, INI, and LOG';
