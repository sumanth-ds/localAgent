import { BaseSkill } from './BaseSkill';
import type { SkillActionResult } from '../../types/skills';
import { RuntimeFactory } from '../ai/RuntimeFactory';
import { z } from 'zod';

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

  protected async handleAction(action: string, params: z.infer<typeof DocumentSummaryParamsSchema>): Promise<SkillActionResult> {
    const text = (params.content || '').trim();
    const fileName = params.fileName || 'Document';
    const maxPoints = params.maxPoints || 5;

    if (!text) {
      return {
        success: false,
        message: 'I need the document text to summarize it. Paste the text here or attach/select the document first.',
        suggestedFollowUp: 'Paste the document text or attach the file, then ask me to summarize it.',
      };
    }

    // Process chunking if document is large (token budgeting)
    const truncatedText = text.slice(0, 5000);
    const runtime = RuntimeFactory.getRuntime();

    const summaryPrompt = `<|im_start|>system
You are an expert document summarizer. Summarize the following text concisely.
Extract the top ${maxPoints} most important points and any actionable decisions.
<|im_end|>
<|im_start|>user
Document Title: ${fileName}
Content:
${truncatedText}
<|im_end|>
<|im_start|>assistant
`;

    try {
      const summary = await runtime.generate(summaryPrompt, {});
      return {
        success: true,
        message: summary.trim(),
        data: { fileName, summary: summary.trim() },
      };
    } catch (e: any) {
      return {
        success: false,
        message: `I couldn't summarize ${fileName} because the local model is unavailable. ${e?.message || ''}`.trim(),
        error: 'MODEL_UNAVAILABLE',
      };
    }
  }
}
