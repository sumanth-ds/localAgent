export type AttachmentType = 'image' | 'pdf' | 'document' | 'spreadsheet' | 'text' | 'audio' | 'video' | 'unknown';

export type AttachmentStatus =
  | 'selected'
  | 'validating'
  | 'ready'
  | 'processing'
  | 'attached'
  | 'failed'
  | 'removed';

export interface ChatAttachment {
  id: string;
  type: AttachmentType;
  mimeType: string;
  originalName: string;
  localUri: string;
  size: number;
  width?: number;
  height?: number;
  thumbnailUri?: string;
  status: AttachmentStatus;
  metadata?: Record<string, string | number | boolean>;
}
