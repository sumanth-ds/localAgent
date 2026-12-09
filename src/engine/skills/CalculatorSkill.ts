import { BaseSkill } from './BaseSkill';
import type { SkillActionResult } from '../../types/skills';
import { z } from 'zod';
import { Logger } from '../diagnostics/Logger';

const CalculatorParamsSchema = z.object({
  expression: z.coerce.string(),
});

export interface CalculatorResult {
  expression: string;
  result: number;
}

export class CalculatorSkill extends BaseSkill<z.infer<typeof CalculatorParamsSchema>, CalculatorResult> {
  id = 'calculator' as const;
  name = 'Calculator';
  description = 'Accurate, deterministic on-device mathematical calculation engine supporting percentages, powers, and complex expressions.';
  category = 'utility' as const;
  supportedActions = ['calculate'];
  requiredPermissions = [];
  securityTier = 1 as const;
  schema = CalculatorParamsSchema;

  /**
   * Evaluates percentage patterns e.g. "18% of 4500" -> 810, "50% of 200" -> 100
   * and clean mathematical expressions with safe evaluation.
   */
  private evaluateSafe(expr: string): number {
    let clean = expr.trim().toLowerCase();

    // Decode URL encodings if present (e.g. %25 -> %)
    try {
      if (clean.includes('%')) {
        clean = decodeURIComponent(clean);
      }
    } catch (e) {
      Logger.debug('CalculatorSkill', 'Literal percent sign not decoded', {
        error: e instanceof Error ? e.message : String(e),
      });
    }

    // Remove commas in numbers (e.g. 4,500 -> 4500)
    clean = clean.replace(/(\d+),(\d+)/g, '$1$2');

    // Handle percentage expressions like "18% of 4500" or "18% * 4500"
    const pctMatch = clean.match(/([\d.]+)\s*%\s*(?:of|\*)\s*([\d.]+)/i);
    if (pctMatch) {
      const p = parseFloat(pctMatch[1]);
      const v = parseFloat(pctMatch[2]);
      if (!isNaN(p) && !isNaN(v)) {
        return (p / 100) * v;
      }
    }

    // Convert multiplication symbols like 12 x 5 or 12 × 5
    clean = clean.replace(/(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)/g, '$1 * $2');

    // Convert powers like 2^3 or 2**3
    clean = clean.replace(/\^/g, '**');

    // Reject dangerous keywords, function calls, or injection attempts
    if (/[a-zA-Z_$]/.test(clean)) {
      throw new Error('Expression contains invalid characters or code injection attempt.');
    }

    // Keep only safe math symbols
    const sanitized = clean.replace(/[^0-9+\-*/().% ]/g, '');
    if (!sanitized) throw new Error('Invalid mathematical expression.');

    // Convert trailing percentages like 50% -> (50/100)
    const withPercentages = sanitized.replace(/(\d+(?:\.\d+)?)\s*%/g, '($1/100)');

    // Safe mathematical parser using controlled Function without scope access
    const result = Function(`'use strict'; return (${withPercentages})`)();
    if (typeof result !== 'number' || isNaN(result) || !isFinite(result)) {
      throw new Error('Calculation resulted in an invalid number.');
    }
    // Round to 6 decimal places to avoid floating point artifacts
    return Math.round(result * 1000000) / 1000000;
  }

  protected async handleAction(action: string, params: z.infer<typeof CalculatorParamsSchema>): Promise<SkillActionResult<CalculatorResult>> {
    try {
      const val = this.evaluateSafe(params.expression);
      return {
        success: true,
        message: `The result of ${params.expression} is **${val}**.`,
        data: { expression: params.expression, result: val },
      };
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      return {
        success: false,
        message: `Calculation error: ${errMsg}`,
        error: errMsg,
      };
    }
  }
}
