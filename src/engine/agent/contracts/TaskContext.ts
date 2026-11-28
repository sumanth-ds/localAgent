import type { AgentAction } from './AgentAction';
import type { TaskStatus } from './AgentTask';

export type ActionExecutionStage =
  | 'REQUESTED'
  | 'ATTEMPTED'
  | 'DISPATCHED'
  | 'OBSERVED'
  | 'VERIFIED'
  | 'FAILED'
  | 'BLOCKED'
  | 'OUTCOME_UNKNOWN';

export type TaskDisposition =
  | 'NEW_TASK'
  | 'CONTINUATION'
  | 'MODIFICATION'
  | 'CONTEXT_SWITCH'
  | 'CANCELLATION'
  | 'RESUME'
  | 'CLARIFICATION_NEEDED';

export type PlaybackState = 'IDLE' | 'PLAYING' | 'PAUSED' | 'ENDED' | 'UNKNOWN';

export interface ObservedUIBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Ephemeral UI element observation.
 * nodeId and bounds are valid only for the observation timestamp and MUST be
 * re-observed/re-matched on the live screen before dispatching a click.
 */
export interface ObservedUIItem {
  index: number;
  title: string;
  subtitle?: string;
  nodeId: string;
  resourceId?: string;
  bounds?: ObservedUIBounds;
  isClickable: boolean;
  observedAt: number;
}

export interface ObservedScreenState {
  packageName: string;
  activityName?: string;
  screenType?: 'HOME' | 'SEARCH_RESULTS' | 'VIDEO_PLAYER' | 'DIALOG' | 'BROWSER' | 'UNKNOWN';
  visibleTitle?: string;
  isMediaPlaying?: boolean;
  observedAt: number;
  itemCount: number;
}

export interface StructuredCommand {
  rawUtterance: string;
  intent:
    | 'OPEN_APP'
    | 'SEARCH'
    | 'PLAY_ITEM'
    | 'PLAY_NEXT'
    | 'PLAY_PREVIOUS'
    | 'SELECT_ITEM'
    | 'GO_BACK'
    | 'SCROLL'
    | 'STOP_CANCEL'
    | 'PAUSE_TASK'
    | 'RESUME_TASK'
    | 'SWITCH_APP'
    | 'MULTI_STEP'
    | 'GENERAL_QA'
    | 'AMBIGUOUS';
  app?: string;
  query?: string;
  ordinalIndex?: number;
  relativeOffset?: number;
  targetCount?: number;
  direction?: 'up' | 'down' | 'left' | 'right';
  isModification: boolean;
  confidence: number;
  clarificationQuestion?: string;
  subCommands?: string[];
}

/**
 * Persistent logical task context stored independently of LLM chat history
 * and voice-listening session timeouts.
 */
export interface PersistentTaskContext {
  taskId: string;
  sessionId: string;
  status: TaskStatus;
  currentApp: string | null;
  currentPackageName: string | null;
  userGoal: string;
  previousCommands: string[];
  completedSteps: string[];
  verifiedResults: string[];
  searchQuery: string | null;
  observedResults: ObservedUIItem[];
  selectedResultIndex: number | null;
  selectedResultTitle: string | null;
  targetItemCount: number;
  playedItemIndices: number[];
  playbackState: PlaybackState;
  lastObservedScreen: ObservedScreenState | null;
  pendingAction: AgentAction | null;
  interruptedFromTaskId: string | null;
  lastError?: string | null;
  createdAt: number;
  updatedAt: number;
}
