// src/hooks/useDictation.ts
// React hook that wraps the DictationNativeModule bridge.
// Provides stable refs, event subscription, and cleanup.

import { useCallback, useEffect, useRef, useState } from 'react';
import { NativeEventEmitter, NativeModules } from 'react-native';

import {
  DICTATION_STATE_CHANGE_EVENT,
  type BankingModeResult,
  DictationLanguage,
  DictationState,
  DictationStateChangeEvent,
  DictationStatus,
  isDictationActive,
  type DictationNativeModuleInterface,
} from '../types/dictation';

const DictationModule =
  NativeModules.DictationNativeModule as DictationNativeModuleInterface;

// ─── Hook return type ─────────────────────────────────────────────────────────

export interface UseDictationResult {
  /** Current session state from the native engine. */
  state: DictationState;
  /** Provisional (unstable) text being recognized. Display-only. */
  provisional: string;
  /** All text committed to the target field this session. */
  committed: string;
  /** True while recording/processing is active. */
  isActive: boolean;
  /** Error from the native engine, if any. */
  error: { code: string; message: string } | null;

  startDictation: () => Promise<void>;
  stopDictation: () => Promise<void>;
  setLanguage: (lang: DictationLanguage) => Promise<void>;
  requestOverlayPermission: () => Promise<boolean>;
  requestAccessibilityPermission: () => Promise<boolean>;
  requestImeSetup: () => Promise<boolean>;
  showBubble: () => Promise<void>;
  hideBubble: () => Promise<void>;
  setAutoShowOnInputFocus: (enabled: boolean) => Promise<void>;
  getDictationStatus: () => Promise<DictationStatus>;
  disableForBankingApps: () => Promise<BankingModeResult>;
}

// ─── Hook implementation ──────────────────────────────────────────────────────

export function useDictation(): UseDictationResult {
  const [state, setState] = useState<DictationState>('IDLE');
  const [provisional, setProvisional] = useState('');
  const [committed, setCommitted] = useState('');
  const [error, setError] = useState<{ code: string; message: string } | null>(
    null,
  );

  // Keep stable refs so event callbacks never capture stale closures
  const stateRef = useRef(state);
  stateRef.current = state;

  // ─── Event subscription ──────────────────────────────────────────────────

  useEffect(() => {
    const emitter = new NativeEventEmitter(
      NativeModules.DictationNativeModule,
    );

    const subscription = emitter.addListener(
      DICTATION_STATE_CHANGE_EVENT,
      (rawEvent: unknown) => {
        const event = rawEvent as DictationStateChangeEvent;
        setState(event.state);
        setProvisional(event.provisional ?? '');
        setCommitted(event.committed ?? '');

        if (event.state === 'ERROR' && event.errorCode) {
          setError({
            code: event.errorCode,
            message: event.errorMessage ?? 'Unknown dictation error',
          });
        } else if (event.state === 'IDLE') {
          setError(null);
        }
      },
    );

    return () => {
      subscription.remove();
    };
  }, []);

  // ─── Actions ─────────────────────────────────────────────────────────────

  const startDictation = useCallback(async () => {
    setError(null);
    setProvisional('');
    setCommitted('');
    await DictationModule.startDictation();
  }, []);

  const stopDictation = useCallback(async () => {
    await DictationModule.stopDictation();
  }, []);

  const setLanguage = useCallback(async (lang: DictationLanguage) => {
    await DictationModule.setLanguage(lang);
  }, []);

  const requestOverlayPermission = useCallback(async () => {
    return DictationModule.requestOverlayPermission();
  }, []);

  const requestAccessibilityPermission = useCallback(async () => {
    return DictationModule.requestAccessibilityPermission();
  }, []);

  const requestImeSetup = useCallback(async () => {
    return DictationModule.requestImeSetup();
  }, []);

  const showBubble = useCallback(async () => {
    await DictationModule.showFloatingBubble();
  }, []);

  const hideBubble = useCallback(async () => {
    await DictationModule.hideFloatingBubble();
  }, []);

  const setAutoShowOnInputFocus = useCallback(async (enabled: boolean) => {
    await DictationModule.setAutoShowOnInputFocus(enabled);
  }, []);

  const getDictationStatus = useCallback(async () => {
    return DictationModule.getDictationStatus();
  }, []);

  const disableForBankingApps = useCallback(async () => {
    return DictationModule.disableForBankingApps();
  }, []);

  return {
    state,
    provisional,
    committed,
    isActive: isDictationActive(state),
    error,
    startDictation,
    stopDictation,
    setLanguage,
    requestOverlayPermission,
    requestAccessibilityPermission,
    requestImeSetup,
    showBubble,
    hideBubble,
    setAutoShowOnInputFocus,
    getDictationStatus,
    disableForBankingApps,
  };
}
