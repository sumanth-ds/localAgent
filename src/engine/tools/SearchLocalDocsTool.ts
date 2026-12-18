import { z } from 'zod';
import type { AgentTool } from '../../types/tools';
import { useNotesStore } from '../../state/useNotesStore';
import { useMemoryStore } from '../../state/useMemoryStore';

const SearchLocalDocsSchema = z.object({
  query: z.coerce.string().min(1),
  limit: z.coerce.number().int().min(1).max(20).optional(),
});

export interface LocalSourceMatch {
  sourceType: 'note' | 'memory';
  id: string;
  title: string;
  snippet: string;
}

export const SearchLocalDocsTool: AgentTool<z.infer<typeof SearchLocalDocsSchema>> = {
  name: 'search_local_docs',
  description: 'Search local notes and personal memory stores without network access.',
  securityTier: 1,
  schema: SearchLocalDocsSchema,
  async execute(params) {
    const limit = params.limit ?? 8;
    const query = params.query.trim();
    const notes = useNotesStore.getState().searchNotes(query).slice(0, limit);
    const queryLower = query.toLowerCase();
    const memories = useMemoryStore
      .getState()
      .memories.filter(
        (m) =>
          m.factText.toLowerCase().includes(queryLower) ||
          m.category.toLowerCase().includes(queryLower)
      )
      .slice(0, limit);

    const matches: LocalSourceMatch[] = [
      ...notes.map((n) => ({
        sourceType: 'note' as const,
        id: n.id,
        title: n.title,
        snippet: n.content.slice(0, 240),
      })),
      ...memories.map((m) => ({
        sourceType: 'memory' as const,
        id: m.id,
        title: m.category,
        snippet: m.factText.slice(0, 240),
      })),
    ].slice(0, limit);

    return {
      status: 'success',
      query,
      matches,
      sourceCount: matches.length,
      message:
        matches.length > 0
          ? `Found ${matches.length} local source(s) for "${query}".`
          : `No local notes or memories matched "${query}".`,
    };
  },
};
