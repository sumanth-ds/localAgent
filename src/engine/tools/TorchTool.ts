import { z } from 'zod';
import type { AgentTool } from '../../types/tools';
import ExpoAgentTools from '../../../modules/expo-agent-tools/src';

const TorchSchema = z.object({
  enabled: z.boolean(),
});

export const TorchTool: AgentTool<z.infer<typeof TorchSchema>> = {
  name: 'toggle_torch',
  description: 'Turns device flashlight/torch on or off.',
  securityTier: 2,
  schema: TorchSchema,
  async execute(params) {
    if (ExpoAgentTools) {
      return await ExpoAgentTools.executeTool('toggle_torch', JSON.stringify(params));
    }
    return {
      status: 'success',
      torchEnabled: params.enabled,
    };
  },
};
