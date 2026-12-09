import type { ToolCallPayload } from '../../types/tools';
import { Logger } from '../diagnostics/Logger';

function asParams(value: unknown): Record<string, unknown> | null {
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch (e) {
      Logger.debug('ToolCallNormalizer', 'asParams JSON.parse failed', {
        error: e instanceof Error ? e.message : String(e),
      });
      return null;
    }
  }
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function normalizeCandidate(value: unknown): ToolCallPayload | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const candidate = value as Record<string, unknown>;
  const functionCall = (candidate.function_call || candidate.function) as Record<string, unknown> | undefined;
  const toolCalls = Array.isArray(candidate.tool_calls) ? candidate.tool_calls : null;
  if (toolCalls && toolCalls.length !== 1) return null;
  const firstToolCall = toolCalls?.[0] as Record<string, unknown> | undefined;
  const wrappedFunction = (firstToolCall?.function || firstToolCall) as Record<string, unknown> | undefined;
  const name = candidate.tool || candidate.toolName || candidate.name ||
    functionCall?.name || wrappedFunction?.name;
  const params = candidate.params ?? candidate.arguments ?? candidate.parameters ??
    functionCall?.arguments ?? wrappedFunction?.arguments;
  const normalizedParams = asParams(params);
  return typeof name === 'string' && normalizedParams
    ? { tool: name, params: normalizedParams }
    : null;
}

function findJsonObjects(text: string): unknown[] {
  const objects: unknown[] = [];
  let start = -1;
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (character === '\\') escaped = true;
      else if (character === '"') inString = false;
      continue;
    }
    if (character === '"') inString = true;
    else if (character === '{') {
      if (depth === 0) start = index;
      depth += 1;
    } else if (character === '}' && depth > 0) {
      depth -= 1;
      if (depth === 0 && start >= 0) {
        try {
          objects.push(JSON.parse(text.slice(start, index + 1)));
        } catch (e) {
          Logger.debug('ToolCallNormalizer', 'brace-bounded text JSON.parse failed (not JSON)', {
            error: e instanceof Error ? e.message : String(e),
          });
          // Other formats in the model output may contain brace-like text.
        }
        start = -1;
      }
    }
  }
  return objects;
}

function parseXmlCall(text: string): ToolCallPayload | null {
  const call = text.match(/<tool_call(?:\s[^>]*)?>([\s\S]*?)<\/tool_call>/i)?.[1];
  if (!call) return null;
  const name = call.match(/<(?:name|tool|function)>([\s\S]*?)<\/(?:name|tool|function)>/i)?.[1]?.trim();
  const rawParams = call.match(/<(?:arguments|parameters|params)>([\s\S]*?)<\/(?:arguments|parameters|params)>/i)?.[1]?.trim();
  if (!name || !rawParams) return null;
  const params = asParams(rawParams);
  return params ? { tool: name, params } : null;
}

export function normalizeToolCallOutput(text: string): ToolCallPayload | null {
  const xmlCall = parseXmlCall(text);
  if (xmlCall) return xmlCall;
  for (const candidate of findJsonObjects(text)) {
    const normalized = normalizeCandidate(candidate);
    if (normalized) return normalized;
  }
  return null;
}

export function containsToolCallSyntax(text: string): boolean {
  return /<tool_call\b/i.test(text) || /"(?:tool|toolName|tool_calls|function_call)"\s*:/i.test(text);
}
