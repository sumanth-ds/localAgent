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
  async execute(params, _context: ToolContext) {
    if (!ExpoAgentTools) {
      throw new Error('Alarm control is unavailable on this device. No alarm was set.');
    }
    const rawResult = await ExpoAgentTools.executeTool('set_alarm', JSON.stringify(params));
    const result = JSON.parse(rawResult) as { status?: string; message?: string };
    if (result.status !== 'success') throw new Error(result.message || 'The device did not confirm the alarm. No success is reported.');
    return result;
  },
};
