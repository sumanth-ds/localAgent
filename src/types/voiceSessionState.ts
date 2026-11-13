/**
 * Discriminated union typed state model for Kyvanta Voice Assistant.
 * Manages behavior, UI, and transitions in a single authoritative state machine.
 */

export type VoiceState =
  | { status: 'idle' }
  | { status: 'attention'; sessionId: string }
  | {
      status: 'listening';
      sessionId: string;
      transcript: string;
      isFinal: boolean;
    }
  | {
      status: 'endpointing';
      sessionId: string;
      transcript: string;
      endpointDetectedAt: number;
    }
  | {
      status: 'thinking';
      sessionId: string;
      transcript: string;
      requestId: string;
    }
  | {
      status: 'speaking';
      sessionId: string;
      responseText: string;
      requestId: string;
      ttsStartedAt: number;
    }
  | {
      status: 'follow_up';
      sessionId: string;
      expiresAt: number;
    }
  | {
      status: 'interrupted';
      sessionId: string;
      interruptedFrom: 'thinking' | 'speaking';
      reason: 'user_speech' | 'user_action' | 'system';
    }
  | {
      status: 'error';
      sessionId?: string;
      code: string;
      message: string;
      recoverable: boolean;
    };

/** How long the assistant keeps the microphone open after it finishes speaking. */
export const FOLLOW_UP_WINDOW_MS = 8000;

/** How long an idle listening turn waits for speech before quietly ending. */
export const LISTENING_INACTIVITY_TIMEOUT_MS = 20000;

export type VoiceEvent =
  | { type: 'ATTENTION'; sessionId: string }
  | { type: 'START_SESSION'; sessionId: string }
  | { type: 'INACTIVITY_TIMEOUT' }
  | { type: 'PARTIAL_TRANSCRIPT'; text: string }
  | { type: 'ENDPOINT_DETECTED'; text: string }
  | { type: 'SPEECH_RESUMED' }
  | { type: 'FINAL_TRANSCRIPT'; text: string; requestId: string }
  | { type: 'RESPONSE_READY'; text: string; requestId: string }
  | { type: 'PLAYBACK_FINISHED'; continueConversation: boolean }
  | { type: 'FOLLOW_UP_SPEECH_DETECTED'; text: string }
  | { type: 'FOLLOW_UP_TIMEOUT' }
  | {
      type: 'INTERRUPTED';
      reason: 'user_speech' | 'user_action' | 'system';
    }
  | { type: 'MICROPHONE_READY' }
  | {
      type: 'ERROR';
      code: string;
      message: string;
      recoverable: boolean;
    }
  | { type: 'RETRY' }
  | { type: 'END_SESSION' };

/**
 * Pure state reducer governing all valid voice session transitions.
 */
export function voiceReducer(state: VoiceState, event: VoiceEvent): VoiceState {
  switch (event.type) {
    case 'ATTENTION':
      return {
        status: 'attention',
        sessionId: event.sessionId,
      };

    case 'START_SESSION':
      // Never clobber live speech that arrived during the short attention cue.
      if (state.status !== 'attention' && state.status !== 'idle') return state;
      return {
        status: 'listening',
        sessionId: event.sessionId,
        transcript: '',
        isFinal: false,
      };

    case 'PARTIAL_TRANSCRIPT':
      if (
        state.status !== 'listening' &&
        state.status !== 'follow_up' &&
        state.status !== 'attention' &&
        state.status !== 'interrupted'
      ) return state;
      return {
        status: 'listening',
        sessionId: state.sessionId,
        transcript: event.text,
        isFinal: false,
      };

    case 'ENDPOINT_DETECTED':
      if (state.status !== 'listening') return state;
      return {
        status: 'endpointing',
        sessionId: state.sessionId,
        transcript: event.text,
        endpointDetectedAt: Date.now(),
      };

    case 'SPEECH_RESUMED':
      if (state.status !== 'endpointing') return state;
      return {
        status: 'listening',
        sessionId: state.sessionId,
        transcript: state.transcript,
        isFinal: false,
      };

    case 'FINAL_TRANSCRIPT':
      if (
        state.status !== 'listening' &&
        state.status !== 'endpointing' &&
        state.status !== 'follow_up' &&
        state.status !== 'attention' &&
        state.status !== 'interrupted'
      ) return state;
      return {
        status: 'thinking',
        sessionId: state.sessionId,
        transcript: event.text,
        requestId: event.requestId,
      };

    case 'RESPONSE_READY':
      if (state.status !== 'thinking') return state;
      return {
        status: 'speaking',
        sessionId: state.sessionId,
        responseText: event.text,
        requestId: event.requestId,
        ttsStartedAt: Date.now(),
      };

    case 'PLAYBACK_FINISHED':
      if (state.status !== 'speaking') return state;
      return event.continueConversation
        ? {
            status: 'follow_up',
            sessionId: state.sessionId,
            expiresAt: Date.now() + FOLLOW_UP_WINDOW_MS,
          }
        : { status: 'idle' };

    case 'FOLLOW_UP_SPEECH_DETECTED':
      if (state.status !== 'follow_up') return state;
      return {
        status: 'listening',
        sessionId: state.sessionId,
        transcript: event.text,
        isFinal: false,
      };

    case 'FOLLOW_UP_TIMEOUT':
      if (state.status !== 'follow_up') return state;
      return { status: 'idle' };

    case 'INACTIVITY_TIMEOUT':
      // Quietly end turns where the microphone was open but no speech arrived.
      if (
        state.status === 'listening' ||
        state.status === 'attention' ||
        state.status === 'endpointing' ||
        state.status === 'follow_up' ||
        state.status === 'interrupted'
      ) {
        return { status: 'idle' };
      }
      return state;

    case 'INTERRUPTED':
      if (state.status !== 'speaking' && state.status !== 'thinking') {
        return state;
      }
      return {
        status: 'interrupted',
        sessionId: state.sessionId,
        interruptedFrom: state.status,
        reason: event.reason,
      };

    case 'MICROPHONE_READY':
      if (state.status !== 'interrupted') return state;
      return {
        status: 'listening',
        sessionId: state.sessionId,
        transcript: '',
        isFinal: false,
      };

    case 'ERROR':
      return {
        status: 'error',
        sessionId: 'sessionId' in state ? state.sessionId : undefined,
        code: event.code,
        message: event.message,
        recoverable: event.recoverable,
      };

    case 'RETRY':
      if (state.status !== 'error') return state;
      if (state.recoverable && state.sessionId) {
        return {
          status: 'listening',
          sessionId: state.sessionId,
          transcript: '',
          isFinal: false,
        };
      }
      return { status: 'idle' };

    case 'END_SESSION':
      return { status: 'idle' };

    default:
      return state;
  }
}

/**
 * Single source of truth for UI presentation corresponding to each state.
 */
export const statePresentation = {
  idle: {
    label: 'Tap to talk',
    animation: 'idle',
  },
  attention: {
    label: 'Listening…',
    animation: 'attention',
  },
  listening: {
    label: 'Listening…',
    animation: 'listening',
  },
  endpointing: {
    label: 'Got it…',
    animation: 'endpointing',
  },
  thinking: {
    label: 'Thinking…',
    animation: 'thinking',
  },
  speaking: {
    label: 'Speaking…',
    animation: 'speaking',
  },
  follow_up: {
    label: 'Listening…',
    animation: 'follow_up',
  },
  interrupted: {
    label: 'Listening to you…',
    animation: 'interrupted',
  },
  error: {
    label: 'Something went wrong',
    animation: 'error',
  },
} as const;

export interface UserFacingError {
  message: string;
  recovery: 'open_settings' | 'retry' | 'download_model' | 'return_to_listening' | 'show_text';
  recoverable: boolean;
}

/**
 * Translates internal native exceptions and error codes into friendly user-facing messages.
 */
export function mapInternalErrorToUserFacing(code: string, message: string): UserFacingError {
  const lowerMsg = (message || '').toLowerCase();
  const lowerCode = (code || '').toLowerCase();

  if (lowerMsg.includes('permission') || lowerCode.includes('permission')) {
    return {
      message: 'Microphone access is needed to talk.',
      recovery: 'open_settings',
      recoverable: true,
    };
  }
  if (lowerMsg.includes('unavailable') || lowerCode.includes('engine') || lowerMsg.includes('not available')) {
    return {
      message: 'Speech recognition is unavailable right now.',
      recovery: 'retry',
      recoverable: true,
    };
  }
  if (lowerMsg.includes('model') || lowerMsg.includes('download') || lowerMsg.includes('install')) {
    return {
      message: "This offline speech model isn't installed.",
      recovery: 'download_model',
      recoverable: true,
    };
  }
  if (lowerMsg.includes('network') || lowerMsg.includes('connect')) {
    return {
      message: "I couldn't connect. Check your connection.",
      recovery: 'retry',
      recoverable: true,
    };
  }
  if (lowerMsg.includes('no speech') || lowerMsg.includes('no match') || lowerMsg.includes('timeout')) {
    return {
      message: "I didn't hear anything. Try again.",
      recovery: 'return_to_listening',
      recoverable: true,
    };
  }
  if (lowerMsg.includes('tts') || lowerMsg.includes('playback') || lowerMsg.includes('speak')) {
    return {
      message: "I couldn't play the response.",
      recovery: 'show_text',
      recoverable: true,
    };
  }
  return {
    message: message || 'Something went wrong. Tap to try again.',
    recovery: 'retry',
    recoverable: true,
  };
}
