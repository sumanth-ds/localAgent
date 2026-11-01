import type { AttachmentType } from '../../types/attachments';

export function formatAttachmentSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function classifyAttachmentType(name: string, mimeType: string): AttachmentType {
  const extension = name.split('.').pop()?.toLowerCase() || '';
  if (mimeType.startsWith('image/') || ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'heic', 'heif'].includes(extension)) return 'image';
  if (mimeType === 'application/pdf' || extension === 'pdf') return 'pdf';
  if (['xls', 'xlsx', 'ods', 'csv', 'tsv'].includes(extension)) return 'spreadsheet';
  if (mimeType.startsWith('audio/') || ['mp3', 'wav', 'm4a', 'aac', 'ogg'].includes(extension)) return 'audio';
  if (mimeType.startsWith('video/') || ['mp4', 'mov', 'mkv', 'webm'].includes(extension)) return 'video';
  if (['txt', 'md', 'markdown', 'json', 'xml', 'html', 'htm', 'rtf', 'log', 'yaml', 'yml', 'ini'].includes(extension)) return 'text';
  if (['doc', 'docx', 'ppt', 'pptx', 'odt', 'odp', 'epub'].includes(extension)) return 'document';
  return 'unknown';
}
