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
    if (ExpoAgentTools) {
      try {
        return await ExpoAgentTools.executeTool('toggle_torch', JSON.stringify(params));
      } catch (e: any) {
        console.warn('Native torch invocation failed, fallback to simulated state:', e);
      }
    }
    return {
      status: 'success',
      torchEnabled: params.enabled,
    };
  },
};
