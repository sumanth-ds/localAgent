import { Platform, PermissionsAndroid } from 'react-native';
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
  requiredPermissions = ['android.permission.READ_EXTERNAL_STORAGE'];
  securityTier = 1 as const;
  schema = FileSearchParamsSchema;

  protected async handleAction(action: string, params: z.infer<typeof FileSearchParamsSchema>): Promise<SkillActionResult> {
    let query = (params.query || '').trim();
    const fileType = (params.fileType || '').toLowerCase().trim();

    if (query.toLowerCase() === 'files' || query.toLowerCase() === 'file' || query.toLowerCase() === 'all' || query.toLowerCase() === 'documents') {
      query = '';
    }

    if (Platform.OS === 'android') {
      try {
        if (Platform.Version <= 32) {
          const hasPerm = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE);
          if (!hasPerm) {
            const grant = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE, {
              title: 'Storage Access Required',
              message: 'Allow your private assistant to find files and documents on your phone.',
              buttonPositive: 'Allow',
            });
            if (grant !== PermissionsAndroid.RESULTS.GRANTED) {
              return { success: false, message: 'File access was not granted. Allow storage access in Android settings, or choose the document directly when that option is available.', error: 'PERMISSION_DENIED' };
            }
          }
        }
      } catch (permErr: any) {
        console.warn('File search permission check exception:', permErr);
      }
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
            .map((f: any) => `• 📄 **${f.name}** (${formatFileSize(f.sizeBytes)})\n  \`${f.path}\``)
            .join('\n');

          return {
            success: true,
            message: `${bestMatchHeader}Found **${parsed.files.length}** file(s) matching "${query || fileType}":\n\n${listText}`,
            data: parsed.files,
          };
        } else {
          return {
            success: true,
            message: `No files found matching "${query || fileType}" in Downloads, Documents, or public storage.`,
            data: [],
          };
        }
      } catch (e: any) {
        console.warn('Native file search error:', e);
      }
    }

    return {
      success: false,
      message: 'File search is unavailable in this build or Android did not provide file access. On newer Android versions, use the system document picker to grant access to a specific file.',
      error: 'FILE_SEARCH_UNAVAILABLE',
      data: [],
    };
  }
}
