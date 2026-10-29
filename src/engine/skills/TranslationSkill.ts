import { BaseSkill } from './BaseSkill';
import type { SkillActionResult } from '../../types/skills';
import { RuntimeFactory } from '../ai/RuntimeFactory';
import { z } from 'zod';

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

  protected async handleAction(action: string, params: z.infer<typeof TranslationParamsSchema>): Promise<SkillActionResult> {
    const input = (params.text || '').trim();
    const target = params.targetLanguage || 'Hindi';

    if (!input) {
      return {
        success: false,
        message: 'Please provide the text you would like to translate.',
        suggestedFollowUp: 'What message should I translate?',
      };
    }

    const runtime = RuntimeFactory.getRuntime();
    const prompt = `<|im_start|>system
You are a precise, offline language translator. Translate the text into ${target}.
Preserve original names, formatting, and polite tone. Provide ONLY the direct translation.
<|im_end|>
<|im_start|>user
${input}
<|im_end|>
<|im_start|>assistant
`;

    try {
      const translated = await runtime.generate(prompt, {});
      return {
        success: true,
        message: translated.trim(),
        data: { original: input, targetLanguage: target, translation: translated.trim() },
      };
    } catch (e: any) {
      return {
        success: false,
        message: `Translation failed: ${e.message}`,
        error: e.message,
      };
    }
  }
}
