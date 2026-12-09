import { z } from 'zod';

export const PromptLabParamsSchema = z.object({
  temperature: z.number().min(0).max(2),
  topK: z.number().int().min(1).max(128),
  topP: z.number().min(0.05).max(1),
  maxTokens: z.number().int().min(32).max(2048),
  systemPrompt: z.string().max(4000),
});

export type PromptLabParams = z.infer<typeof PromptLabParamsSchema>;

export const DEFAULT_PROMPT_LAB_PARAMS: PromptLabParams = {
  temperature: 0.7,
  topK: 40,
  topP: 0.95,
  maxTokens: 512,
  systemPrompt: 'You are a concise, private, on-device AI assistant.',
};

export function validatePromptLabParams(
  input: Partial<PromptLabParams>
): { ok: true; data: PromptLabParams } | { ok: false; error: string } {
  const merged = { ...DEFAULT_PROMPT_LAB_PARAMS, ...input };
  const parsed = PromptLabParamsSchema.safeParse(merged);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      ok: false,
      error: issue ? `${issue.path.join('.')}: ${issue.message}` : 'Invalid Prompt Lab parameters',
    };
  }
  return { ok: true, data: parsed.data };
}
