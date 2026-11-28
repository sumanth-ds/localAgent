import ExpoAgentTools from '../../../modules/expo-agent-tools/src';
import { YouTubeHandler } from '../../engine/agent/handlers/YouTubeHandler';
import type { AgentAction } from '../../engine/agent/contracts/AgentAction';
import type { ExecutionContext } from '../../engine/agent/contracts/ExecutionContext';
import type { ExecutionResult } from '../../engine/agent/contracts/ExecutionResult';

/**
 * YouTube navigation and direct-profile playback adapter.
 * Strictly distinguishes navigation/handoff from verified playback state.
 */
export class YouTubeNavigationAdapter {
  private static handler = new YouTubeHandler();

  static async execute(action: AgentAction, context: ExecutionContext): Promise<ExecutionResult> {
    const op = action.operation.toUpperCase();

    if (op === 'SELECT_RESULT' || op === 'PLAY_ITEM' || op === 'UI_CLICK_NODE') {
      if (context.distributionProfile !== 'direct') {
        return {
          schemaVersion: 1,
          success: false,
          status: 'CAPABILITY_DENIED',
          executionMethod: 'ACCESSIBILITY',
          evidenceLevel: 'NOT_ATTEMPTED',
          message: 'Selecting a specific YouTube result requires the direct distribution profile with Accessibility access.',
          verified: false,
          errorCode: 'CAPABILITY_DENIED',
        };
      }

      if (!ExpoAgentTools) {
        return {
          schemaVersion: 1,
          success: false,
          status: 'FAILED',
          executionMethod: 'ACCESSIBILITY',
          evidenceLevel: 'NOT_ATTEMPTED',
          message: 'Native agent tools module is unavailable on this platform.',
          verified: false,
          errorCode: 'NATIVE_MODULE_UNAVAILABLE',
        };
      }

      const nodeId = typeof action.parameters.nodeId === 'string' ? action.parameters.nodeId : '';
      const targetTitle = typeof action.parameters.title === 'string' ? action.parameters.title : action.target || '';
      const clickRaw = nodeId
        ? await ExpoAgentTools.executeDeviceAction('UI_CLICK_NODE', nodeId, '{}')
        : await ExpoAgentTools.executeDeviceAction('UI_CLICK', targetTitle, '{}');

      const clickParsed = JSON.parse(clickRaw) as {
        success?: boolean;
        evidenceLevel?: string;
        message?: string;
        blockedByPolicy?: boolean;
      };

      if (clickParsed.blockedByPolicy) {
        return {
          schemaVersion: 1,
          success: false,
          status: 'CAPABILITY_DENIED',
          executionMethod: 'ACCESSIBILITY',
          evidenceLevel: 'NOT_ATTEMPTED',
          message: clickParsed.message || 'Blocked by distribution policy.',
          verified: false,
          errorCode: 'CAPABILITY_DENIED',
        };
      }

      if (!clickParsed.success) {
        return {
          schemaVersion: 1,
          success: false,
          status: clickParsed.evidenceLevel === 'OUTCOME_UNKNOWN' ? 'OUTCOME_UNKNOWN' : 'FAILED',
          executionMethod: 'ACCESSIBILITY',
          evidenceLevel: (clickParsed.evidenceLevel as ExecutionResult['evidenceLevel']) || 'ATTEMPTED',
          message: clickParsed.message || 'Could not click the selected YouTube result.',
          verified: false,
        };
      }

      // Independently verify playback started
      const verifyRaw = await ExpoAgentTools.executeDeviceAction(
        'VERIFY_PLAYBACK',
        'com.google.android.youtube',
        JSON.stringify({ timeoutMs: 1800 })
      );
      const verifyParsed = JSON.parse(verifyRaw) as {
        success?: boolean;
        evidenceLevel?: string;
        message?: string;
      };

      return {
        schemaVersion: 1,
        success: Boolean(verifyParsed.success),
        status: verifyParsed.success ? 'SUCCESS' : 'OUTCOME_UNKNOWN',
        executionMethod: 'ACCESSIBILITY',
        evidenceLevel: verifyParsed.success ? 'VERIFIED_COMPLETED' : 'OUTCOME_UNKNOWN',
        message: verifyParsed.success
          ? `Playing ${targetTitle || 'selected video'}.`
          : verifyParsed.message || 'Video was tapped, but playback could not be verified.',
        verified: Boolean(verifyParsed.success),
        data: { title: targetTitle, nodeId },
      };
    }

    const query = String(action.parameters.query || action.target || '');
    const mappedAction =
      op === 'SEARCH_VIDEO' || op === 'SEARCH'
        ? 'search'
        : op === 'OPEN_VIDEO' || op === 'PLAY'
          ? 'search_and_play'
          : 'open';

    const res = await this.handler.handle(mappedAction, { query });
    return {
      schemaVersion: 1,
      success: res.success,
      status: res.success ? 'SUCCESS' : 'FAILED',
      executionMethod: 'ANDROID_INTENT',
      evidenceLevel: res.success ? 'HANDED_OFF' : 'ATTEMPTED',
      message: res.message,
      verified: false,
      data: res.openedUrl ? { openedUrl: res.openedUrl } : undefined,
    };
  }
}
