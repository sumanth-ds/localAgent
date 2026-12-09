import { z } from 'zod';
import type { AgentTool } from '../../types/tools';
import { useNotesStore } from '../../state/useNotesStore';

const NotesSchema = z.object({
  title: z.coerce.string(),
  content: z.coerce.string(),
  tags: z.array(z.string()).optional(),
});

export const NotesTool: AgentTool<z.infer<typeof NotesSchema>> = {
  name: 'create_note',
  description: 'Creates a local note stored privately in persistent storage.',
  securityTier: 2,
  schema: NotesSchema,
  async execute(params) {
    const note = useNotesStore.getState().addNote(
      params.title,
      params.content,
      params.tags,
    );

    return {
      status: 'success',
      noteId: note.id,
      title: params.title,
      message: `Saved note "${params.title}": ${params.content}`,
    };
  },
};
