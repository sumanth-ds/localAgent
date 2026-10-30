import { BaseSkill } from './BaseSkill';
import type { SkillActionResult } from '../../types/skills';
import { useMemoryStore } from '../../state/useMemoryStore';
import { z } from 'zod';

const MemoryParamsSchema = z.object({
  fact: z.coerce.string().optional(),
  query: z.coerce.string().optional(),
  id: z.coerce.string().optional(),
  category: z.enum(['user_preference', 'personal_fact', 'contact_note', 'work_task', 'general_context']).optional(),
});

export class MemorySkill extends BaseSkill<z.infer<typeof MemoryParamsSchema>> {
  id = 'personal_memory' as const;
  name = 'Personal Memory';
  description = 'Private on-device memory store to remember, inspect, search, and recall personalized facts with full data control.';
  category = 'intelligence' as const;
  supportedActions = ['save', 'search', 'list', 'delete', 'clear_all'];
  requiredPermissions = [];
  securityTier = 2 as const;
  schema = MemoryParamsSchema;

  protected async handleAction(action: string, params: z.infer<typeof MemoryParamsSchema>): Promise<SkillActionResult> {
    const store = useMemoryStore.getState();

    switch (action) {
      case 'save': {
        const fact = (params.fact || '').trim();
        if (!fact) throw new Error('Memory fact cannot be empty.');
        store.addMemory(fact, params.category || 'personal_fact');
        return {
          success: true,
          message: `Remembered: "${fact}".`,
          data: { fact },
        };
      }
      case 'search': {
        const q = (params.query || '').trim();
        const results = store.searchMemories(q);
        if (results.length > 0) {
          return {
            success: true,
            message: `Found ${results.length} memory item(s):\n` + results.map((m) => `• ${m.factText}`).join('\n'),
            data: results,
          };
        }
        return {
          success: true,
          message: `No saved memories matching "${q}".`,
          data: [],
        };
      }
      case 'list': {
        const all = store.memories;
        return {
          success: true,
          message: all.length > 0 ? `You have ${all.length} saved memory fact(s).` : 'Your memory vault is empty.',
          data: all,
        };
      }
      case 'delete': {
        if (!params.id) throw new Error('Memory ID is required to delete.');
        await store.deleteMemory(params.id);
        return {
          success: true,
          message: 'Memory deleted from private vault.',
        };
      }
      case 'clear_all': {
        await store.clearAll();
        return {
          success: true,
          message: 'All memories cleared from private device vault.',
        };
      }
      default:
        throw new Error(`Unsupported memory action: ${action}`);
    }
  }
}
