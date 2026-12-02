import { BaseSkill } from './BaseSkill';
import type { SkillActionResult } from '../../types/skills';
import { useNotesStore } from '../../state/useNotesStore';
import { z } from 'zod';
import { RuntimeFactory } from '../ai/RuntimeFactory';
import { ContentRefinementEngine } from '../content/ContentRefinementEngine';
import type { ContentOperation } from '../content/ContentRefinementTypes';

const NotesParamsSchema = z.object({
  title: z.coerce.string().optional(),
  content: z.coerce.string().optional(),
  query: z.coerce.string().optional(),
  id: z.coerce.string().optional(),
  category: z.enum(['note', 'task', 'meeting']).optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  dueDate: z.coerce.string().optional(),
  checklist: z.array(z.string()).optional(),
  tags: z.array(z.string()).optional(),
  patch: z.record(z.any()).optional(),
  operation: z.enum(['REWRITE', 'REPHRASE', 'SUMMARIZE', 'TRANSLATE', 'GRAMMAR_FIX', 'PROFESSIONALIZE', 'SIMPLIFY', 'EXPAND', 'SHORTEN']).optional(),
  instruction: z.string().optional(),
});

export class NotesSkill extends BaseSkill<z.infer<typeof NotesParamsSchema>> {
  id = 'notes' as const;
  name = 'Notes';
  description = 'Unified on-device Notes, Tasks, and Meeting Notes: create, view, edit, search, pin, complete, and delete.';
  category = 'productivity' as const;
  supportedActions = ['create', 'view', 'edit', 'search', 'pin', 'delete', 'list', 'complete', 'rewrite', 'summarize'];
  requiredPermissions = [];
  securityTier = 2 as const;
  schema = NotesParamsSchema;

  parseIntent(utterance: string) {
    const attachment = utterance.match(/\n\nExtracted text from [^:\n]+:\n([\s\S]*)$/);
    const request = attachment ? utterance.slice(0, attachment.index).trim() : utterance;
    if (!/\bnote\b/i.test(request)) return null;
    const contentMatch = request.match(/:\s*([\s\S]+)$/);
    const directive = contentMatch ? request.slice(0, contentMatch.index).trim() : request;
    const operationMatch = directive.match(/\b(?:rewrite|rephrase|improve|professionalize|simplify|shorten|shorter|summarize|proofread|correct grammar|fix grammar|trim whitespace|remove extra spaces|normalize line endings|capitalize first letter|normalize punctuation)\b/i);
    if (!operationMatch) return null;

    const operation: ContentOperation = /\b(?:summarize)\b/i.test(operationMatch[0])
      ? 'SUMMARIZE'
      : /\b(?:shorten|shorter|concise)\b/i.test(directive)
        ? 'SHORTEN'
        : /\bsimplify\b/i.test(directive)
          ? 'SIMPLIFY'
          : /\b(?:proofread|correct grammar|fix grammar|trim whitespace|remove extra spaces|normalize line endings|capitalize first letter|normalize punctuation)\b/i.test(directive)
            ? 'GRAMMAR_FIX'
            : /\b(?:professionalize|professionally|professional)\b/i.test(utterance)
              ? 'PROFESSIONALIZE'
              : /\brephrase\b/i.test(operationMatch[0]) ? 'REPHRASE' : 'REWRITE';
    const action = operation === 'SUMMARIZE' ? 'summarize' : 'rewrite';
    const explicitContent = contentMatch?.[1]?.trim() || attachment?.[1]?.trim();
    const instruction = directive;
    const title = directive.match(/\bnote\s+["“]([^"”]+)["”]/i)?.[1];
    const notes = useNotesStore.getState().searchNotes(title || '');
    const params = {
      operation,
      instruction,
      content: explicitContent || undefined,
      id: !explicitContent && notes.length === 1 ? notes[0].id : undefined,
      query: !explicitContent && notes.length > 1 ? title || '' : undefined,
    };
    return {
      skill: this.id,
      action,
      params,
      confidence: 1,
      requiresConfirmation: false,
    };
  }

  protected async handleAction(
    action: string,
    params: z.infer<typeof NotesParamsSchema>,
    context?: import('../../types/tools').ToolContext,
  ): Promise<SkillActionResult> {
    const store = useNotesStore.getState();

    switch (action) {
      case 'create': {
        const category = params.category ?? 'note';
        const content = params.content?.trim() || '';
        const title = params.title?.trim() || (category === 'task' ? '' : 'Note');
        if (!content && !(category === 'task' && title)) {
          return { success: false, message: 'What should the note say? Nothing was saved.' };
        }
        const checklist = params.checklist?.map((text, idx) => ({
          id: `chk-${Date.now()}-${idx}`,
          text: text.trim(),
          isCompleted: false,
        })).filter((c) => c.text.length > 0);
        const note = store.addNote(title || 'Untitled Task', content, params.tags, {
          category,
          priority: params.priority,
          dueDate: params.dueDate,
          checklist,
        });
        return {
          success: true,
          message: `Saved ${category} "${note.title}".`,
          data: note,
        };
      }
      case 'search': {
        const results = store.searchNotes(params.query || '', params.category ?? 'all');
        return {
          success: true,
          message: results.length > 0 ? `Found ${results.length} matching note(s).` : 'No matching notes found.',
          data: results,
        };
      }
      case 'list':
      case 'view': {
        const all = params.category ? store.getByCategory(params.category) : store.notes;
        return {
          success: true,
          message: all.length > 0 ? `You have ${all.length} note(s).` : 'Your notes vault is empty.',
          data: all,
        };
      }
      case 'complete': {
        let targetId = params.id;
        if (!targetId) {
          const pending = store.getPendingTasks();
          if (pending.length > 0) {
            targetId = pending[0].id;
          } else {
            return { success: false, message: 'No pending tasks to complete.' };
          }
        }
        const isCompleted = store.toggleComplete(targetId);
        return {
          success: true,
          message: isCompleted ? 'Marked as completed.' : 'Reopened item.',
          data: { isCompleted },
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
      case 'rewrite':
      case 'summarize': {
        const matches = params.id
          ? store.notes.filter((note) => note.id === params.id)
          : params.content
            ? []
            : store.searchNotes(params.query || '');
        if (!params.content && matches.length !== 1) {
          return {
            success: false,
            message: matches.length > 1
              ? 'I found several notes. Please name the note you want me to refine.'
              : 'Please provide the note text or identify one saved note. No note was changed.',
            error: matches.length > 1 ? 'AMBIGUOUS_NOTE' : 'NOTE_NOT_FOUND',
          };
        }
        const source = params.content || matches[0]?.content || '';
        const operation: ContentOperation = action === 'summarize'
          ? 'SUMMARIZE'
          : params.operation || 'REWRITE';
        const result = await ContentRefinementEngine.getInstance().refine({
          skillId: this.id,
          action,
          operation,
          content: source,
          instruction: params.instruction || `${action} the note without changing its meaning.`,
          userRequested: context?.contentRefinementAllowed ?? true,
        }, RuntimeFactory.getRuntime(), context?.signal);
        if (!result.decision.required) {
          return {
            success: false,
            message: 'No note transformation was explicitly requested. The saved original was not changed.',
            error: 'REFINEMENT_NOT_REQUESTED',
            data: result.transformation,
          };
        }
        if (result.status === 'fallback') {
          return {
            success: false,
            message: `I couldn't safely refine that note. Its original content was not changed. ${result.error || ''}`.trim(),
            error: 'REFINEMENT_FALLBACK',
            data: result.transformation,
          };
        }
        return {
          success: true,
          message: `**Original note:**\n${source}\n\n**AI refined preview:**\n${result.transformation.transformed}\n\nThe saved note was not changed.`,
          data: result.transformation,
        };
      }
      default:
        throw new Error(`Unsupported notes action: ${action}`);
    }
  }
}
