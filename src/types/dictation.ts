// src/types/dictation.ts
// TypeScript contracts for the Kyvanta dictation bridge.
// Zero `any` — strict types only.

/**
 * All lifecycle states for a single dictation session.
 * Must mirror DictationState.kt exactly.
 */
export type DictationState =
  | 'IDLE'
  | 'STARTING'
  | 'RECORDING'
  | 'PROCESSING'
  | 'FINALIZING'
  | 'COMMITTING'
  | 'COMPLETED'
  | 'ERROR';

/** Payload emitted on the 'kyvanta:dictation:stateChange' event. */
export interface DictationStateChangeEvent {
  state: DictationState;
  /** Current provisional (not-yet-committed) text. Display only — do not insert. */
  provisional: string;
  /** All text committed to the target field this session. */
  committed: string;
  errorCode?: string;
  errorMessage?: string;
}

/** Status snapshot from getDictationStatus(). */
export interface DictationStatus {
  state: DictationState;
  sessionId: string;
  isActive: boolean;
  overlayPermission: boolean;
}

/** Supported dictation languages. */
export type DictationLanguage = 'auto' | 'en-US' | 'hi-IN' | 'ta-IN';

export interface BankingModeResult {
  disabledDictationA11y: boolean;
  disabledAgentA11y: boolean;
  overlaysHidden: boolean;
}

/**
 * Native module interface — matches DictationNativeModule.kt exactly.
 * Access via: NativeModules.DictationNativeModule
 */
export interface DictationNativeModuleInterface {
  startDictation(): Promise<string | null>;
  stopDictation(): Promise<boolean>;
  setLanguage(language: DictationLanguage): Promise<boolean>;
  getDictationStatus(): Promise<DictationStatus>;
  requestOverlayPermission(): Promise<boolean>;
  requestAccessibilityPermission(): Promise<boolean>;
  requestImeSetup(): Promise<boolean>;
  showFloatingBubble(): Promise<boolean>;
  hideFloatingBubble(): Promise<boolean>;
  setAutoShowOnInputFocus(enabled: boolean): Promise<boolean>;
  setAlwaysShowFloatingMic(enabled: boolean): Promise<boolean>;
  isAlwaysShowFloatingMic(): Promise<boolean>;
  disableForBankingApps(): Promise<BankingModeResult>;
  addListener(eventName: string): void;
  removeListeners(count: number): void;
}

/** Event name emitted by the native module. */
export const DICTATION_STATE_CHANGE_EVENT = 'kyvanta:dictation:stateChange' as const;

/** States where active recording/processing is happening. */
export const ACTIVE_DICTATION_STATES: DictationState[] = [
  'STARTING',
  'RECORDING',
  'PROCESSING',
  'FINALIZING',
  'COMMITTING',
];

export function isDictationActive(state: DictationState): boolean {
  return ACTIVE_DICTATION_STATES.includes(state);
}
