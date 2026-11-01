import * as FileSystem from 'expo-file-system/legacy';
import type { ChatAttachment } from '../../types/attachments';
import { classifyAttachmentType } from './AttachmentMetadata';

const ATTACHMENTS_DIRECTORY = `${FileSystem.documentDirectory || ''}chat-attachments/`;
const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;

export async function persistPickedAttachment(file: {
  uri: string;
  name: string;
  mimeType?: string | null;
  size?: number | null;
}): Promise<ChatAttachment> {
  if (!FileSystem.documentDirectory) throw new Error('Private attachment storage is unavailable on this device.');
  if (!file.uri) throw new Error('The selected file has no readable local URI.');
  const info = await FileSystem.getInfoAsync(file.uri);
  if (!info.exists) throw new Error('The selected file is no longer available.');
  const size = file.size ?? info.size ?? 0;
  if (size > MAX_ATTACHMENT_BYTES) throw new Error('Attachments must be 20 MB or smaller.');

  const id = `attachment-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const extension = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
  await FileSystem.makeDirectoryAsync(ATTACHMENTS_DIRECTORY, { intermediates: true });
  const localUri = `${ATTACHMENTS_DIRECTORY}${id}.${extension}`;
  await FileSystem.copyAsync({ from: file.uri, to: localUri });

  return {
    id,
    type: classifyAttachmentType(file.name, file.mimeType || ''),
    mimeType: file.mimeType || guessMimeType(extension),
    originalName: file.name,
    localUri,
    size,
    status: 'ready',
  };
}

export async function removePersistedAttachment(attachment: ChatAttachment): Promise<void> {
  if (!attachment.localUri.startsWith(ATTACHMENTS_DIRECTORY)) return;
  await FileSystem.deleteAsync(attachment.localUri, { idempotent: true });
}

function guessMimeType(extension: string): string {
  const knownTypes: Record<string, string> = {
    pdf: 'application/pdf',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    txt: 'text/plain',
    csv: 'text/csv',
    json: 'application/json',
  };
  return knownTypes[extension] || 'application/octet-stream';
}
