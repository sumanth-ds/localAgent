import { z } from 'zod';
import type { AgentTool } from '../../types/tools';
import ExpoAgentTools from '../../../modules/expo-agent-tools/src';

const TorchSchema = z.object({
  enabled: z.preprocess((val) => {
    if (typeof val === 'string') {
      const lower = val.trim().toLowerCase();
      return lower === 'true' || lower === 'on' || lower === '1';
    }
    return Boolean(val);
  }, z.boolean()),
});

export const TorchTool: AgentTool<z.infer<typeof TorchSchema>> = {
  name: 'toggle_torch',
  description: 'Turns device flashlight/torch on or off.',
  securityTier: 2,
  schema: TorchSchema,
  async execute(params) {
    if (!ExpoAgentTools) {
      throw new Error('Flashlight control is unavailable on this device. No change was made.');
    }
    const rawResult = await ExpoAgentTools.executeTool('toggle_torch', JSON.stringify(params));
    const result = JSON.parse(rawResult) as { status?: string; message?: string; torchEnabled?: boolean };
    if (result.status !== 'success') throw new Error(result.message || 'The device did not confirm the flashlight change.');
    return result;
  },
};
