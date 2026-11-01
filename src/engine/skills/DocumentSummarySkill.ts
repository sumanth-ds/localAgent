import { BaseSkill } from './BaseSkill';
import type { SkillActionResult } from '../../types/skills';
import { RuntimeFactory } from '../ai/RuntimeFactory';
import { z } from 'zod';
import { ContentRefinementEngine } from '../content/ContentRefinementEngine';

const DocumentSummaryParamsSchema = z.object({
  content: z.coerce.string().optional(),
  fileName: z.coerce.string().optional(),
  maxPoints: z.coerce.number().optional(),
});

export class DocumentSummarySkill extends BaseSkill<z.infer<typeof DocumentSummaryParamsSchema>> {
  id = 'document_summary' as const;
  name = 'Document Summarization';
  description = 'Summarizes text, markdown, and local document files extracting core findings, key takeaways, and action items.';
  category = 'intelligence' as const;
  supportedActions = ['summarize'];
  requiredPermissions = [];
  securityTier = 1 as const;
  schema = DocumentSummaryParamsSchema;

  protected async handleAction(
    action: string,
    params: z.infer<typeof DocumentSummaryParamsSchema>,
    context?: import('../../types/tools').ToolContext,
  ): Promise<SkillActionResult> {
    const text = params.content || '';
    const fileName = params.fileName || 'Document';
    const maxPoints = params.maxPoints || 5;

    if (!text) {
      return {
        success: false,
        message: 'I need the document text to summarize it. Paste the text here or attach/select the document first.',
        suggestedFollowUp: 'Paste the document text or attach the file, then ask me to summarize it.',
      };
    }

    const result = await ContentRefinementEngine.getInstance().refine({
      skillId: this.id,
      action,
      operation: 'SUMMARIZE',
      content: text,
      instruction: `Summarize the document "${fileName}" in no more than ${maxPoints} concise key points. Include decisions and action items only when they are explicitly stated.`,
      userRequested: context?.contentRefinementAllowed ?? true,
    }, RuntimeFactory.getRuntime(), context?.signal);
    if (!result.decision.required) {
      return {
        success: false,
        message: 'No summarization was explicitly requested, so the original was left unchanged.',
        error: 'REFINEMENT_NOT_REQUESTED',
        data: { ...result.transformation, fileName, refinement: result.decision },
      };
    }
    if (result.status === 'fallback') {
      return {
        success: false,
        message: `I couldn't safely summarize ${fileName}; the original document content remains unchanged. ${result.error || ''}`.trim(),
        error: 'REFINEMENT_FALLBACK',
        data: { ...result.transformation, fileName, refinement: result.decision },
      };
    }
    return {
      success: true,
      message: `**Summary of ${fileName}:**\n${result.transformation.transformed}`,
      data: { ...result.transformation, fileName, refinement: result.decision },
    };
  }
}
