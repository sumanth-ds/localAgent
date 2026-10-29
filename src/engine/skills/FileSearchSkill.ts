import { BaseSkill } from './BaseSkill';
import type { SkillActionResult } from '../../types/skills';
import ExpoAgentTools from '../../../modules/expo-agent-tools/src';
import { z } from 'zod';

const FileSearchParamsSchema = z.object({
  query: z.coerce.string().optional(),
  fileType: z.coerce.string().optional(),
  path: z.coerce.string().optional(),
});

export class FileSearchSkill extends BaseSkill<z.infer<typeof FileSearchParamsSchema>> {
  id = 'file_search' as const;
  name = 'File Search';
  description = 'Locate local user-accessible documents, PDFs, and files using Android Storage Access Framework.';
  category = 'utility' as const;
  supportedActions = ['search', 'list'];
  requiredPermissions = ['android.permission.READ_EXTERNAL_STORAGE'];
  securityTier = 1 as const;
  schema = FileSearchParamsSchema;

  protected async handleAction(action: string, params: z.infer<typeof FileSearchParamsSchema>): Promise<SkillActionResult> {
    const query = (params.query || '').trim();
    const fileType = (params.fileType || '').toLowerCase();

    if (ExpoAgentTools) {
      try {
        const res = await ExpoAgentTools.executeTool('search_files', JSON.stringify({ query, fileType }));
        const parsed = typeof res === 'string' ? JSON.parse(res) : res;
        if (parsed.files && parsed.files.length > 0) {
          return {
            success: true,
            message: `Found ${parsed.files.length} file(s) matching "${query}".`,
            data: parsed.files,
          };
        }
      } catch (e: any) {
        console.warn('Native file search error:', e);
      }
    }

    return {
      success: true,
      message: `Searching on-device storage for files matching "${query}"${fileType ? ` [${fileType}]` : ''}.`,
      data: [],
    };
  }
}
