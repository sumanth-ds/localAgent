import { z } from 'zod';
import type { AgentTool } from '../../types/tools';
import ExpoAgentTools from '../../../modules/expo-agent-tools/src';

const DeviceStatusSchema = z.object({});

export const DeviceStatusTool: AgentTool = {
  name: 'get_battery',
  description: 'Reads current device battery percentage and charging status.',
  securityTier: 1, // Read-only Safe
  schema: DeviceStatusSchema,
  async execute() {
    if (ExpoAgentTools) {
      return await ExpoAgentTools.executeTool('get_battery', '{}');
    }
    return {
      batteryLevel: 84,
      isCharging: false,
    };
  },
};
