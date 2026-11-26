import { YouTubeHandler } from '../../engine/agent/handlers/YouTubeHandler';
import type { AgentAction } from '../../engine/agent/contracts/AgentAction';
import type { ExecutionContext } from '../../engine/agent/contracts/ExecutionContext';
import type { ExecutionResult } from '../../engine/agent/contracts/ExecutionResult';

/**
 * YouTube navigation adapter.
 * Distinguishes navigation/handoff from verified playback state.
 */
export class YouTubeNavigationAdapter {
  private static handler = new YouTubeHandler();

  static async execute(action: AgentAction, _context: ExecutionContext): Promise<ExecutionResult> {
    const query = String(action.parameters.query || action.target || '');
    const mappedAction =
      action.operation === 'SEARCH_VIDEO' || action.operation === 'SEARCH'
        ? 'search'
        : action.operation === 'OPEN_VIDEO' || action.operation === 'PLAY'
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
