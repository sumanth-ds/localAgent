import { BaseSkill } from './BaseSkill';
import type { SkillActionResult } from '../../types/skills';
import { useNotesStore } from '../../state/useNotesStore';
import { z } from 'zod';

const NotesParamsSchema = z.object({
  title: z.coerce.string().optional(),
  content: z.coerce.string().optional(),
  query: z.coerce.string().optional(),
  id: z.coerce.string().optional(),
  tags: z.array(z.string()).optional(),
  patch: z.record(z.any()).optional(),
});

export class NotesSkill extends BaseSkill<z.infer<typeof NotesParamsSchema>> {
  id = 'notes' as const;
  name = 'Notes';
  description = 'Create, view, edit, search, pin, and delete personal notes stored securely on-device.';
  category = 'productivity' as const;
  supportedActions = ['create', 'view', 'edit', 'search', 'pin', 'delete', 'list'];
  requiredPermissions = [];
  securityTier = 2 as const;
  schema = NotesParamsSchema;

  protected async handleAction(action: string, params: z.infer<typeof NotesParamsSchema>): Promise<SkillActionResult> {
    const store = useNotesStore.getState();

    switch (action) {
      case 'create': {
        const content = params.content?.trim() || '';
        if (!content) return { success: false, message: 'What should the note say? Nothing was saved.' };
        const title = params.title || 'Note';
        const note = store.addNote(title, content, params.tags);
        return {
          success: true,
          message: `Saved note "${note.title}".`,
          data: note,
        };
      }
      case 'search': {
        const results = store.searchNotes(params.query || '');
        return {
          success: true,
          message: results.length > 0 ? `Found ${results.length} matching note(s).` : 'No matching notes found.',
          data: results,
        };
      }
      case 'list':
      case 'view': {
        const all = store.notes;
        return {
          success: true,
          message: all.length > 0 ? `You have ${all.length} note(s).` : 'Your notes vault is empty.',
          data: all,
        };
      }
      case 'pin': {
        if (!params.id) throw new Error('Note ID is required to pin.');
        const isPinned = store.togglePin(params.id);
        return {
          success: true,
          message: isPinned ? 'Note pinned to top.' : 'Note unpinned.',
          data: { isPinned },
        };
      }
      case 'delete': {
        if (!params.id) throw new Error('Note ID is required to delete.');
        const ok = store.deleteNote(params.id);
        return {
          success: ok,
          message: ok ? 'Note deleted successfully.' : 'Note not found.',
        };
      }
      case 'edit': {
        if (!params.id) throw new Error('Note ID is required to edit.');
        const ok = store.updateNote(params.id, params.patch || { title: params.title, content: params.content });
        return {
          success: ok,
          message: ok ? 'Note updated successfully.' : 'Note not found.',
        };
      }
      default:
        throw new Error(`Unsupported notes action: ${action}`);
    }
  }
}
