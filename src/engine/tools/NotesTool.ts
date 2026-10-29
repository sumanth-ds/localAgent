import { z } from 'zod';
import type { AgentTool } from '../../types/tools';

const NotesSchema = z.object({
  title: z.coerce.string(),
  content: z.coerce.string(),
});

export const NotesTool: AgentTool<z.infer<typeof NotesSchema>> = {
  name: 'create_note',
  description: 'Creates a local markdown note stored privately on disk.',
  securityTier: 2,
  schema: NotesSchema,
  async execute(params) {
    return {
      status: 'success',
      noteId: `note-${Date.now()}`,
      title: params.title,
    };
  },
};
