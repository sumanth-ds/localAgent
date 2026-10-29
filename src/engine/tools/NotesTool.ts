import { z } from 'zod';
import type { AgentTool } from '../../types/tools';
import { useMemoryStore } from '../../state/useMemoryStore';

const NotesSchema = z.object({
  title: z.coerce.string(),
  content: z.coerce.string(),
});

export const NotesTool: AgentTool<z.infer<typeof NotesSchema>> = {
  name: 'create_note',
  description: 'Creates a local note stored privately in persistent storage.',
  securityTier: 2,
  schema: NotesSchema,
  async execute(params) {
    const noteId = `note-${Date.now()}`;
    // Persist note into local persistent memory store under 'work_task'
    useMemoryStore.getState().addMemory(`Note [${params.title}]: ${params.content}`, 'work_task');

    return {
      status: 'success',
      noteId,
      title: params.title,
      message: `Saved note "${params.title}": ${params.content}`,
    };
  },
};
