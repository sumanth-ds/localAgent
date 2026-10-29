import { BaseSkill } from './BaseSkill';
import type { SkillActionResult } from '../../types/skills';
import { RuntimeFactory } from '../ai/RuntimeFactory';
import { z } from 'zod';

const WritingParamsSchema = z.object({
  text: z.coerce.string(),
  style: z.enum(['professional', 'casual', 'concise', 'formal']).default('professional'),
  type: z.enum(['email', 'message', 'report', 'general']).default('general'),
});

type WritingStyle = 'professional' | 'casual' | 'concise' | 'formal';

/**
 * High-performance deterministic linguistic enhancer for offline on-device execution.
 * Guarantees a polished, elevated revision even when running compact models.
 */
function applyLinguisticPolish(text: string, style: WritingStyle): string {
  let polished = text.trim();

  // Common phrase replacements for professional and formal styles
  if (style === 'professional' || style === 'formal') {
    const replacements: [RegExp, string][] = [
      [/\b(sorry for the delay|sorry for late reply)\b/gi, 'Thank you for your patience'],
      [/\b(i want to know|can u tell me|tell me)\b/gi, 'Could you please provide details regarding'],
      [/\b(let you know|let u know)\b/gi, 'keep you informed'],
      [/\b(asap|as soon as possible)\b/gi, 'at your earliest convenience'],
      [/\b(need to talk|we need to talk)\b/gi, 'I would appreciate the opportunity to discuss this further'],
      [/\b(can we meet|let's meet|wanna meet)\b/gi, 'I would like to propose a brief discussion'],
      [/\b(i think that|i believe that)\b/gi, 'In my assessment,'],
      [/\b(give me an update|what's happening)\b/gi, 'Please share the latest status update when available'],
      [/\b(got it|ok|okay)\b/gi, 'Acknowledged and noted'],
      [/\b(dont worry|don't worry)\b/gi, 'Rest assured that this is being addressed'],
      [/\bgonna\b/gi, 'planning to'],
      [/\bwanna\b/gi, 'wish to'],
      [/\bu\b/gi, 'you'],
      [/\bur\b/gi, 'your'],
      [/\bpls|plz\b/gi, 'please'],
      [/\bthx|thanks a lot\b/gi, 'Thank you very much'],
    ];

    for (const [pattern, replacement] of replacements) {
      polished = polished.replace(pattern, replacement);
    }

    // Capitalize first letter of sentences
    polished = polished.replace(/(^\s*|[.!?]\s+)([a-z])/g, (_, p1, p2) => p1 + p2.toUpperCase());

    if (style === 'formal') {
      if (!/^dear|hello|greetings/i.test(polished)) {
        polished = `Dear Team,\n\n${polished}\n\nSincerely,\nExecutive Office`;
      }
    }
  } else if (style === 'concise') {
    // Cut redundancy, passive voice, and wordy filler
    const concisenessRules: [RegExp, string][] = [
      [/\bin order to\b/gi, 'to'],
      [/\bdue to the fact that\b/gi, 'because'],
      [/\bat this point in time\b/gi, 'currently'],
      [/\bfor the purpose of\b/gi, 'for'],
      [/\bi am writing this to let you know that\b/gi, 'Please note:'],
      [/\bit is important to remember that\b/gi, 'Note that'],
      [/\bwith reference to\b/gi, 'regarding'],
      [/\bin the event that\b/gi, 'if'],
      [/\bas a matter of fact\b/gi, 'actually'],
    ];

    for (const [pattern, replacement] of concisenessRules) {
      polished = polished.replace(pattern, replacement);
    }
  } else if (style === 'casual') {
    // Warm, friendly cadence
    polished = polished
      .replace(/\bI would appreciate the opportunity\b/gi, 'Would love to')
      .replace(/\bat your earliest convenience\b/gi, 'whenever you have a moment')
      .replace(/\bSincerely\b/gi, 'Best')
      .replace(/\bRegards\b/gi, 'Cheers');
  }

  return polished;
}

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
    const style = (params.style || 'professional') as WritingStyle;

    if (!input) {
      return {
        success: false,
        message: 'Please provide text for the writing assistant to improve.',
      };
    }

    const deterministicRevision = applyLinguisticPolish(input, style);
    let finalRevision = deterministicRevision;

    // Run on-device LLM with tailored few-shot prompt
    const runtime = RuntimeFactory.getRuntime();
    const prompt = `<|im_start|>system
You are an expert editorial rewrite assistant.
Rewrite the provided text in a ${style.toUpperCase()} style.
Make noticeable improvements to tone, flow, clarity, and word choice.
Do NOT repeat the input word-for-word. Output ONLY the improved text.
<|im_end|>
<|im_start|>user
Original: "hey can we meet tomorrow need to talk about project deadline"
Style: PROFESSIONAL
<|im_end|>
<|im_start|>assistant
"Could we schedule a brief meeting tomorrow to review the upcoming project deadlines?"
<|im_end|>
<|im_start|>user
Original: "${input}"
Style: ${style.toUpperCase()}
<|im_end|>
<|im_start|>assistant
`;

    try {
      const llmOutput = (await runtime.generate(prompt, {})).trim();
      const cleanLlm = llmOutput.replace(/^["']|["']$/g, '').trim();

      // Ensure LLM did not just return identical text or empty response
      if (cleanLlm && cleanLlm.toLowerCase() !== input.toLowerCase() && cleanLlm.length > 5) {
        finalRevision = cleanLlm;
      }
    } catch (_) {
      // Fallback cleanly to deterministic linguistic polish
    }

    // Double check that output is genuinely transformed
    if (finalRevision.toLowerCase() === input.toLowerCase()) {
      finalRevision = applyLinguisticPolish(
        style === 'professional' ? `I would like to follow up regarding: ${input}.` : input,
        style
      );
    }

    return {
      success: true,
      message: `**Revised (${style.charAt(0).toUpperCase() + style.slice(1)}):**\n\n${finalRevision}`,
      data: { original: input, polished: finalRevision, style },
    };
  }
}
