import { BaseSkill } from './BaseSkill';
import type { SkillActionResult } from '../../types/skills';
import { RuntimeFactory } from '../ai/RuntimeFactory';
import { z } from 'zod';
import { ContentRefinementEngine } from '../content/ContentRefinementEngine';
import type { ContentOperation } from '../content/ContentRefinementTypes';

const WritingParamsSchema = z.object({
  text: z.coerce.string(),
  style: z.enum(['professional', 'casual', 'concise', 'formal']).default('professional'),
  type: z.enum(['email', 'message', 'report', 'general']).default('general'),
  operation: z.enum(['REWRITE', 'REPHRASE', 'SUMMARIZE', 'TRANSLATE', 'GRAMMAR_FIX', 'PROFESSIONALIZE', 'SIMPLIFY', 'EXPAND', 'SHORTEN']).optional(),
  instruction: z.string().optional(),
});

type WritingStyle = 'professional' | 'casual' | 'concise' | 'formal';

export class WritingSkill extends BaseSkill<z.infer<typeof WritingParamsSchema>> {
  id = 'writing_assistant' as const;
  name = 'Writing Assistant';
  description = 'Drafts, rewrites, proofreads, and elevates emails and messages across professional, concise, or formal styles.';
  category = 'intelligence' as const;
  supportedActions = ['rewrite', 'draft', 'proofread'];
  requiredPermissions = [];
  securityTier = 1 as const;
  schema = WritingParamsSchema;

  protected async handleAction(
    action: string,
    params: z.infer<typeof WritingParamsSchema>,
    context?: import('../../types/tools').ToolContext,
  ): Promise<SkillActionResult> {
    const input = (params.text || '').trim();
    const style = (params.style || 'professional') as WritingStyle;

    if (!input) {
      return {
        success: false,
        message: 'Please provide text for the writing assistant to improve.',
      };
    }

    const operation: ContentOperation = params.operation ||
      (action === 'proofread' ? 'GRAMMAR_FIX' :
        style === 'professional' || style === 'formal' ? 'PROFESSIONALIZE' :
          style === 'concise' ? 'SHORTEN' : 'REWRITE');
    const instruction = params.instruction || `Rewrite the supplied content in a ${style} style.`;
    const result = await ContentRefinementEngine.getInstance().refine({
      skillId: this.id,
      action,
      operation,
      content: input,
      instruction,
      userRequested: context?.contentRefinementAllowed ?? true,
    }, RuntimeFactory.getRuntime(), context?.signal);
    if (!result.decision.required) {
      return {
        success: false,
        message: 'No content transformation was explicitly requested, so the original was left unchanged.',
        error: 'REFINEMENT_NOT_REQUESTED',
        data: { transformation: result.transformation, refinement: result.decision },
      };
    }
    if (result.status === 'fallback') {
      return {
        success: false,
        message: `I couldn't safely refine that content, so I kept the original unchanged. ${result.error || ''}`.trim(),
        error: 'REFINEMENT_FALLBACK',
        data: { transformation: result.transformation, refinement: result.decision },
      };
    }

    return {
      success: true,
      message: result.transformation.changed
        ? `**Original:**\n${input}\n\n**AI refined (${style}):**\n${result.transformation.transformed}`
        : 'No changes were needed; the original content is unchanged.',
      data: { ...result.transformation, refinement: result.decision },
    };
  }
}
