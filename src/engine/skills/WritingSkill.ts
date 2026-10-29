import { BaseSkill } from './BaseSkill';
import type { SkillActionResult } from '../../types/skills';
import { RuntimeFactory } from '../ai/RuntimeFactory';
import { z } from 'zod';

const WritingParamsSchema = z.object({
  text: z.coerce.string(),
  style: z.enum(['professional', 'casual', 'concise', 'formal']).default('professional'),
  type: z.enum(['email', 'message', 'report', 'general']).default('general'),
});

export class WritingSkill extends BaseSkill<z.infer<typeof WritingParamsSchema>> {
  id = 'writing_assistant' as const;
  name = 'Writing Assistant';
  description = 'Drafts, rewrites, proofreads, and elevates emails and messages across professional, concise, or formal styles.';
  category = 'intelligence' as const;
  supportedActions = ['rewrite', 'draft', 'proofread'];
  requiredPermissions = [];
  securityTier = 1 as const;
  schema = WritingParamsSchema;

  protected async handleAction(action: string, params: z.infer<typeof WritingParamsSchema>): Promise<SkillActionResult> {
    const input = (params.text || '').trim();
    const style = params.style || 'professional';

    if (!input) {
      return {
        success: false,
        message: 'Please provide text for the writing assistant to improve.',
      };
    }

    const runtime = RuntimeFactory.getRuntime();
    const prompt = `<|im_start|>system
You are an expert executive writing assistant. 
Task: ${action.toUpperCase()}
Style: ${style.toUpperCase()}
Audience: ${params.type.toUpperCase()}
Output ONLY the revised, polished text without commentary.
<|im_end|>
<|im_start|>user
${input}
<|im_end|>
<|im_start|>assistant
`;

    try {
      const output = await runtime.generate(prompt, {});
      return {
        success: true,
        message: output.trim(),
        data: { original: input, polished: output.trim(), style },
      };
    } catch (e: any) {
      return {
        success: false,
        message: `Writing assistant error: ${e.message}`,
        error: e.message,
      };
    }
  }
}
