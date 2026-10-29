import { z } from 'zod';
import type { AgentTool } from '../../types/tools';
import { useMemoryStore } from '../../state/useMemoryStore';

const MemorySchema = z.object({
  fact: z.coerce.string(),
  category: z.enum(['user_preference', 'personal_fact', 'contact_note', 'work_task', 'general_context']).default('personal_fact'),
});

export const MemoryTool: AgentTool<z.infer<typeof MemorySchema>> = {
  name: 'save_memory',
  description: 'Stores a personal declarative fact in the persistent local memory store.',
  securityTier: 2,
  schema: MemorySchema,
  async execute(params) {
    useMemoryStore.getState().addMemory(params.fact, params.category);
    return {
      status: 'success',
      factSaved: params.fact,
    };
  },
};
