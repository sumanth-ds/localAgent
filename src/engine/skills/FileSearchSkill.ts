import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { BaseSkill } from './BaseSkill';
import type { SkillActionResult } from '../../types/skills';
import ExpoAgentTools from '../../../modules/expo-agent-tools/src';
import { z } from 'zod';

const FileSearchParamsSchema = z.object({
  query: z.coerce.string().optional(),
  fileType: z.coerce.string().optional(),
  path: z.coerce.string().optional(),
});

function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

export class FileSearchSkill extends BaseSkill<z.infer<typeof FileSearchParamsSchema>> {
  id = 'file_search' as const;
  name = 'File Search';
  description = 'Locate local user-accessible documents, PDFs, downloads, and files across on-device storage.';
  category = 'utility' as const;
  supportedActions = ['search', 'list'];
  requiredPermissions = [];
  securityTier = 1 as const;
  schema = FileSearchParamsSchema;

  protected async handleAction(action: string, params: z.infer<typeof FileSearchParamsSchema>): Promise<SkillActionResult> {
    let query = (params.query || '').trim();
    const fileType = (params.fileType || '').toLowerCase().trim();

    if (query.toLowerCase() === 'files' || query.toLowerCase() === 'file' || query.toLowerCase() === 'all' || query.toLowerCase() === 'documents') {
      query = '';
    }

    if (ExpoAgentTools) {
      try {
        const res = await ExpoAgentTools.executeTool('search_files', JSON.stringify({ query, fileType }));
        const parsed = typeof res === 'string' ? JSON.parse(res) : res;

        if (parsed.files && parsed.files.length > 0) {
          let bestMatchHeader = '';
          if (parsed.bestMatch && parsed.files.length > 1) {
            bestMatchHeader = `🎯 **Top Match:** ${parsed.bestMatch.name} (${formatFileSize(parsed.bestMatch.sizeBytes)})\n  \`${parsed.bestMatch.path}\`\n\n`;
          }

          const fileItems = parsed.files.slice(0, 10);
          const listText = fileItems
            .map((f: { name?: string; sizeBytes?: number; path?: string }) => `• 📄 **${f.name}** (${formatFileSize(f.sizeBytes ?? 0)})\n  \`${f.path}\``)
            .join('\n');

          return {
            success: true,
            message: `${bestMatchHeader}Found **${parsed.files.length}** file(s) matching "${query || fileType}":\n\n${listText}`,
            data: parsed.files,
          };
        }
      } catch (e: unknown) {
        console.warn('Native file search error:', e);
      }
    }

    // Android's scoped-storage rules block broad document scans. Ask the user
    // to grant access to one folder through the system picker and search there.
    if (Platform.OS === 'android') {
      try {
        const access = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
        if (!access.granted) return { success: false, message: 'Folder access was cancelled. Choose a folder to search local files.' };
        const uris = await FileSystem.StorageAccessFramework.readDirectoryAsync(access.directoryUri);
        const files = await Promise.all(uris.map(async (uri) => {
          const info = await FileSystem.getInfoAsync(uri);
          const encodedName = uri.split('/').pop() || '';
          const name = decodeURIComponent(encodedName.replace(/\?.*$/, '')).replace(/^[^:]*:/, '') || 'Document';
          return { uri, name, sizeBytes: info.exists ? info.size || 0 : 0, isDirectory: info.exists && info.isDirectory === true };
        }));
        const matches = files.filter((file) => !file.isDirectory &&
          (!query || file.name.toLowerCase().includes(query.toLowerCase())) &&
          (!fileType || file.name.toLowerCase().endsWith(`.${fileType}`)));
        return {
          success: matches.length > 0,
          message: matches.length
            ? `Found ${matches.length} matching file(s) in the selected folder:\n${matches.slice(0, 10).map((file) => `• ${file.name} (${formatFileSize(file.sizeBytes)})`).join('\n')}`
            : `No files matched "${query || fileType || 'your search'}" in the selected folder.`,
          data: matches.slice(0, 10),
        };
      } catch (error: unknown) {
        return { success: false, message: `Could not search that folder: ${error instanceof Error ? error.message : 'access unavailable'}`, error: 'FILE_SEARCH_FAILED' };
      }
    }

    return {
      success: false,
      message: 'File search is unavailable on this platform. Use the document button in chat to select a supported text file.',
      error: 'FILE_SEARCH_UNAVAILABLE',
      data: [],
    };
  }
}
