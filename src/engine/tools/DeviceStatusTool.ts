import { z } from 'zod';
import type { AgentTool } from '../../types/tools';
import ExpoAgentTools from '../../../modules/expo-agent-tools/src';

const DeviceStatusSchema = z.object({});

export const DeviceStatusTool: AgentTool = {
  name: 'get_battery',
  description: 'Reads current device battery percentage and charging status from native hardware.',
  securityTier: 1, // Read-only Safe
  schema: DeviceStatusSchema,
  async execute() {
    if (ExpoAgentTools) {
      try {
        const res = await ExpoAgentTools.executeTool('get_battery', '{}');
        const parsed = typeof res === 'string' ? JSON.parse(res) : res;
        if (parsed && typeof parsed.batteryLevel === 'number') {
          return {
            batteryLevel: parsed.batteryLevel,
            isCharging: Boolean(parsed.isCharging),
          };
        }
      } catch (e: unknown) {
        console.warn('Native battery status call failed:', e);
      }
    }
    throw new Error('Device battery hardware status is currently unavailable.');
  },
};
