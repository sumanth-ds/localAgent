import type { ContentOperation } from './ContentRefinementTypes';

export interface ContentRefinementValidation {
  valid: boolean;
  content: string;
  error?: string;
}

const MAX_TRANSFORMED_CHARS = 12000;

export function extractProtectedValues(content: string): string[] {
  const patterns = [
    /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,
    /\bhttps?:\/\/[^\s<>"']+/gi,
    /\bwww\.[^\s<>"']+/gi,
    /\b(?:\+?\d[\d\s().-]{6,}\d)\b/g,
    /\b\d{4}-\d{1,2}-\d{1,2}\b/g,
    /\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/g,
    /\b\d{1,2}:\d{2}(?:\s?[ap]m)?\b/gi,
    /(?:[$€£₹]\s?\d[\d,.]*|\b\d[\d,.]*\s?(?:USD|EUR|GBP|INR|dollars?|euros?|rupees?)\b)/gi,
    /\b\d+(?:[.,]\d+)*%?\b/g,
    /\b[A-Za-z0-9_-]*\d[A-Za-z0-9._/-]*\b/g,
    /\b[\w.-]+\.(?:pdf|docx?|xlsx?|pptx?|csv|txt|json|zip|png|jpe?g|webp)\b/gi,
  ];
  const values = new Set<string>();
  for (const pattern of patterns) {
    for (const match of content.matchAll(pattern)) {
      if (match[0].trim()) values.add(match[0].trim());
    }
  }
  const commonCapitalizedWords = new Set([
    'a', 'an', 'and', 'at', 'budget', 'can', 'contact', 'dear', 'email', 'for',
    'good', 'hello', 'hi', 'i', 'it', 'he', 'she', 'let', 'make', 'on', 'our',
    'please', 'project', 'rewrite', 'send', 'summarize', 'the', 'they', 'this',
    'those', 'these', 'to', 'translate', 'visit', 'we', 'you', 'your', 'my', 'their', 'tomorrow',
    'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
  ]);
  const properNounPattern = /\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*\b/g;
  for (const match of content.matchAll(properNounPattern)) {
    const properWords = match[0].split(/\s+/)
      .filter((word) => !commonCapitalizedWords.has(word.toLowerCase()));
    properWords.forEach((word) => values.add(word));
    if (properWords.length > 1) values.add(properWords.join(' '));
  }
  return [...values];
}

function validateStructuredOutput(
  candidate: string,
  operation: ContentOperation,
): string | null {
  const trimmed = candidate.trim();
  if (!trimmed.startsWith('{')) return candidate;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const response = parsed as Record<string, unknown>;
    if (typeof response.content !== 'string') return null;
    if (typeof response.operation === 'string' &&
        response.operation.toUpperCase() !== operation) return null;
    return response.content;
  } catch {
    return null;
  }
}

export function validateRefinedContent(
  original: string,
  candidate: string,
  operation: ContentOperation,
): ContentRefinementValidation {
  const content = validateStructuredOutput(candidate, operation);
  if (content === null) return { valid: false, content: original, error: 'The model returned malformed content.' };
  const trimmed = content.trim();
  if (!trimmed) return { valid: false, content: original, error: 'The model returned empty content.' };
  if (trimmed.length > MAX_TRANSFORMED_CHARS ||
      trimmed.length > Math.max(1000, original.length * 4 + 500)) {
    return { valid: false, content: original, error: 'The model output exceeded the safe length limit.' };
  }
  if (/```|<tool_call\b|"(?:tool|toolName|tool_calls|function_call)"\s*:/i.test(trimmed)) {
    return { valid: false, content: original, error: 'The model returned a non-content response.' };
  }
  const missingValue = extractProtectedValues(original).find(
    (value) => !trimmed.includes(value),
  );
  if (missingValue) {
    return {
      valid: false,
      content: original,
      error: 'A protected value was changed or omitted.',
    };
  }
  return { valid: true, content: trimmed };
}

export function applyDeterministicRefinement(
  instruction: string,
  content: string,
): string | null {
  const normalizedInstruction = instruction.toLowerCase();
  if (!/\b(trim|whitespace|extra spaces|line endings|capitalize first letter|normalize punctuation)\b/.test(normalizedInstruction)) {
    return null;
  }

  let result = content.replace(/\r\n?/g, '\n');
  if (/\b(trim|whitespace)\b/.test(normalizedInstruction)) {
    result = result.split('\n').map((line) => line.replace(/[ \t]+$/g, '')).join('\n').trim();
  }
  if (/\b(extra spaces|whitespace)\b/.test(normalizedInstruction)) {
    result = result.replace(/[ \t]{2,}/g, ' ');
  }
  if (/\bcapitalize first letter\b/.test(normalizedInstruction)) {
    result = result.replace(/[a-z]/, (letter) => letter.toUpperCase());
  }
  if (/\bnormalize punctuation\b/.test(normalizedInstruction)) {
    result = result.replace(/([!?.,])\1+/g, '$1');
  }
  return result;
}
