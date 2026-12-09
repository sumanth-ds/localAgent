import { BaseSkill } from './BaseSkill';
import type { SkillActionResult } from '../../types/skills';
import { RuntimeFactory } from '../ai/RuntimeFactory';
import { z } from 'zod';
import { ContentRefinementEngine } from '../content/ContentRefinementEngine';

const TranslationParamsSchema = z.object({
  text: z.coerce.string(),
  targetLanguage: z.coerce.string().default('Hindi'),
  sourceLanguage: z.coerce.string().optional(),
});

export class TranslationSkill extends BaseSkill<z.infer<typeof TranslationParamsSchema>> {
  id = 'translation' as const;
  name = 'Translation';
  description = 'Local on-device translation across major languages preserving formatting, names, and tone.';
  category = 'intelligence' as const;
  supportedActions = ['translate'];
  requiredPermissions = [];
  securityTier = 1 as const;
  schema = TranslationParamsSchema;

  protected async handleAction(
    action: string,
    params: z.infer<typeof TranslationParamsSchema>,
    context?: import('../../types/tools').ToolContext,
  ): Promise<SkillActionResult> {
    const input = params.text || '';
    const target = params.targetLanguage || 'Hindi';
    const sourceHint =
      params.sourceLanguage && params.sourceLanguage.toLowerCase() !== 'auto'
        ? ` from ${params.sourceLanguage}`
        : '';

    if (!input) {
      return {
        success: false,
        message: 'Please provide the text you would like to translate.',
        suggestedFollowUp: 'What message should I translate?',
      };
    }

    const result = await ContentRefinementEngine.getInstance().refine({
      skillId: this.id,
      action,
      operation: 'TRANSLATE',
      content: input,
      instruction: `Translate the supplied content${sourceHint} into ${target}, preserving its meaning and formatting.`,
      userRequested: context?.contentRefinementAllowed ?? true,
    }, RuntimeFactory.getRuntime(), context?.signal);
    if (!result.decision.required) {
      return {
        success: false,
        message: 'No translation was explicitly requested, so the original was left unchanged.',
        error: 'REFINEMENT_NOT_REQUESTED',
        data: { ...result.transformation, targetLanguage: target, refinement: result.decision },
      };
    }
    if (result.status === 'fallback') {
      return {
        success: false,
        message: `I couldn't safely translate that content. The original remains unchanged. ${result.error || ''}`.trim(),
        error: 'REFINEMENT_FALLBACK',
        data: { ...result.transformation, targetLanguage: target, refinement: result.decision },
      };
    }
    return {
      success: true,
      message: `**Original:**\n${input}\n\n**${target} translation:**\n${result.transformation.transformed}`,
      data: { ...result.transformation, targetLanguage: target, refinement: result.decision },
    };
  }
}
