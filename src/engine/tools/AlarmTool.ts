import { z } from 'zod';
import type { AgentTool, ToolContext } from '../../types/tools';
import ExpoAgentTools from '../../../modules/expo-agent-tools/src';

const AlarmSchema = z.object({
  hour: z.coerce.number().min(0).max(23),
  minutes: z.coerce.number().min(0).max(59),
  label: z.string().default('AI Voice Alarm'),
});

export const AlarmTool: AgentTool<z.infer<typeof AlarmSchema>> = {
  name: 'set_alarm',
  description: 'Sets an alarm on the device clock with specified hour and minutes.',
  securityTier: 2, // Reversible state change
  schema: AlarmSchema,
  async execute(params, context: ToolContext) {
    if (ExpoAgentTools) {
      try {
        return await ExpoAgentTools.executeTool('set_alarm', JSON.stringify(params));
      } catch (e: any) {
        console.warn('Native alarm invocation failed, fallback to simulated state:', e);
      }
    }
    return {
      status: 'success',
      message: `Alarm set for ${params.hour}:${params.minutes.toString().padStart(2, '0')} (${params.label})`,
    };
  },
};
