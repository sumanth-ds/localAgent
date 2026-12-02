import { z } from 'zod';
import type { AgentTool } from '../../types/tools';
import { useNotesStore } from '../../state/useNotesStore';

const NotesSchema = z.object({
  title: z.coerce.string(),
  content: z.coerce.string(),
  category: z.enum(['note', 'task', 'meeting']).optional(),
  tags: z.array(z.string()).optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  dueDate: z.coerce.string().optional(),
});

export const NotesTool: AgentTool<z.infer<typeof NotesSchema>> = {
  name: 'create_note',
  description: 'Creates a local note, task, or meeting note stored privately in persistent storage.',
  securityTier: 2,
  schema: NotesSchema,
  async execute(params) {
    const note = useNotesStore.getState().addNote(
      params.title,
      params.content,
      params.tags,
      {
        category: params.category ?? 'note',
        priority: params.priority,
        dueDate: params.dueDate,
      }
    );

    return {
      status: 'success',
      noteId: note.id,
      category: note.category,
      title: params.title,
      message: `Saved ${note.category} "${params.title}": ${params.content}`,
    };
  },
};
