import { z } from 'zod';
import * as FileSystem from 'expo-file-system/legacy';
import type { AgentTool } from '../../types/tools';
import { useNotesStore } from '../../state/useNotesStore';

const SaveReportSchema = z.object({
  title: z.coerce.string().min(1).max(120),
  content: z.coerce.string().min(1),
  filename: z.coerce.string().optional(),
});

function sanitizeReportFilename(raw: string): string {
  const base = raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return `${base || 'agent_report'}_${Date.now()}.md`;
}

export const SaveReportTool: AgentTool<z.infer<typeof SaveReportSchema>> = {
  name: 'save_report',
  description: 'Save a structured report locally and verify the file exists.',
  securityTier: 2,
  schema: SaveReportSchema,
  async execute(params) {
    const filename = params.filename
      ? sanitizeReportFilename(params.filename)
      : sanitizeReportFilename(params.title);
    const body = `# ${params.title.trim()}\n\n${params.content.trim()}\n`;

    const baseDir = FileSystem.documentDirectory;
    if (baseDir) {
      const reportsDir = `${baseDir}reports/`;
      const filePath = `${reportsDir}${filename}`;
      await FileSystem.makeDirectoryAsync(reportsDir, { intermediates: true });
      await FileSystem.writeAsStringAsync(filePath, body);
      const info = await FileSystem.getInfoAsync(filePath);
      const sizeBytes = info.exists ? (info.size ?? body.length) : 0;
      const verified = info.exists && sizeBytes > 0;

      if (!verified) {
        return {
          status: 'failed',
          filePath,
          verified: false,
          message: `Report write could not be verified at ${filePath}.`,
        };
      }

      return {
        status: 'success',
        filePath,
        verified: true,
        sizeBytes,
        message: `Report saved and verified at ${filePath}.`,
      };
    }

    // Fallback when running in headless/Node test environments without documentDirectory
    const note = useNotesStore.getState().addNote(params.title, body, ['agent_report']);
    const saved = useNotesStore.getState().notes.some((n) => n.id === note.id);
    return {
      status: saved ? 'success' : 'failed',
      filePath: `local-notes://${note.id}`,
      verified: saved,
      sizeBytes: body.length,
      message: saved
        ? `Report saved and verified in local store (note ${note.id}).`
        : 'Report could not be verified in local store.',
    };
  },
};
