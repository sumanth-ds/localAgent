import { useState, useCallback } from 'react';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import type { ChatAttachment } from '../../../types/attachments';
import { persistPickedAttachment, removePersistedAttachment } from '../../../engine/documents/ChatAttachmentStorage';
import { extractDocumentText } from '../../../engine/documents/DocumentTextExtractor';

export interface SelectedDocumentState {
  attachment: ChatAttachment;
  content: string;
  processingError?: string;
}

export function useChatAttachments(onDocumentError?: (message: string) => void) {
  const [selectedDocument, setSelectedDocument] = useState<SelectedDocumentState | null>(null);
  const [isReadingDocument, setIsReadingDocument] = useState(false);

  const processPickedAsset = useCallback(
    async (file: { uri: string; name: string; mimeType?: string | null; size?: number | null }) => {
      const previousAttachment = selectedDocument?.attachment;
      setIsReadingDocument(true);

      const attachment = await persistPickedAttachment(file);

      if (previousAttachment && previousAttachment.id !== attachment.id) {
        void removePersistedAttachment(previousAttachment).catch((error: unknown) => {
          console.warn('[useChatAttachments] Could not replace the previous draft attachment:', error);
        });
      }

      setSelectedDocument({
        attachment: { ...attachment, status: 'processing' },
        content: '',
      });

      let content = '';
      let processingError: string | undefined;

      if (['image', 'pdf', 'document', 'spreadsheet', 'text'].includes(attachment.type)) {
        try {
          content = await extractDocumentText(attachment.localUri, attachment.originalName, attachment.size);
        } catch (error) {
          processingError = error instanceof Error ? error.message : 'Local text extraction failed.';
        }
      } else {
        processingError = 'This file type can be attached, but this model cannot analyze its contents.';
      }

      setSelectedDocument({
        attachment: { ...attachment, status: 'ready' },
        content,
        processingError,
      });
    },
    [selectedDocument]
  );

  const chooseImage = useCallback(async () => {
    if (isReadingDocument) return;

    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        onDocumentError?.('Allow Photos & Media access to select an image from your gallery.');
        return;
      }

      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: false,
        quality: 1,
      });

      if (picked.canceled || !picked.assets?.[0]) return;
      const asset = picked.assets[0];
      const fallbackName = asset.uri.split('/').pop() || `image-${Date.now()}.jpg`;

      await processPickedAsset({
        uri: asset.uri,
        name: asset.fileName || fallbackName,
        mimeType: asset.mimeType || 'image/jpeg',
        size: asset.fileSize ?? null,
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error || 'Could not open image gallery.');
      onDocumentError?.(message);
    } finally {
      setIsReadingDocument(false);
    }
  }, [isReadingDocument, onDocumentError, processPickedAsset]);

  const pickDocumentWithTypes = useCallback(
    async (mimeTypes: string[]) => {
      if (isReadingDocument) return;

      try {
        const picked = await DocumentPicker.getDocumentAsync({
          type: mimeTypes,
          copyToCacheDirectory: true,
          multiple: false,
        });

        if (picked.canceled || !picked.assets?.[0]) return;
        await processPickedAsset(picked.assets[0]);
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error || 'Try another file or a text based format.');
        onDocumentError?.(message);
      } finally {
        setIsReadingDocument(false);
      }
    },
    [isReadingDocument, onDocumentError, processPickedAsset]
  );

  const chooseFile = useCallback(async () => {
    await pickDocumentWithTypes(['*/*']);
  }, [pickDocumentWithTypes]);

  const chooseDocument = useCallback(async () => {
    await pickDocumentWithTypes(['*/*', 'image/*']);
  }, [pickDocumentWithTypes]);

  const removeDraftAttachment = useCallback(() => {
    if (!selectedDocument?.attachment) return;
    const toRemove = selectedDocument.attachment;
    setSelectedDocument(null);
    void removePersistedAttachment(toRemove).catch((error) => {
      console.warn('[useChatAttachments] Failed to delete draft attachment file:', error);
    });
  }, [selectedDocument]);

  const clearSelectedDocument = useCallback(() => {
    setSelectedDocument(null);
  }, []);

  return {
    selectedDocument,
    isReadingDocument,
    chooseImage,
    chooseFile,
    chooseDocument,
    removeDraftAttachment,
    clearSelectedDocument,
  };
}
