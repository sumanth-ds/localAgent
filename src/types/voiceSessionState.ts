/**
 * Discriminated union typed state model for Kyvanta Voice Assistant.
 * Manages behavior, UI, and transitions in a single authoritative state machine.
 */

export type VoiceState =
  | { status: 'idle' }
  | {
      status: 'listening';
      sessionId: string;
      transcript: string;
      isFinal: boolean;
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

export type VoiceEvent =
  | { type: 'START_SESSION'; sessionId: string }
  | { type: 'PARTIAL_TRANSCRIPT'; text: string }
  | { type: 'FINAL_TRANSCRIPT'; text: string; requestId: string }
  | { type: 'RESPONSE_READY'; text: string; requestId: string }
  | { type: 'PLAYBACK_FINISHED'; continueConversation: boolean }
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
    case 'START_SESSION':
      return {
        status: 'listening',
        sessionId: event.sessionId,
        transcript: '',
        isFinal: false,
      };

    case 'PARTIAL_TRANSCRIPT':
      if (state.status !== 'listening') return state;
      return {
        ...state,
        transcript: event.text,
        isFinal: false,
      };

    case 'FINAL_TRANSCRIPT':
      if (state.status !== 'listening') return state;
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
      };

    case 'PLAYBACK_FINISHED':
      if (state.status !== 'speaking') return state;
      return event.continueConversation
        ? {
            status: 'listening',
            sessionId: state.sessionId,
            transcript: '',
            isFinal: false,
          }
        : { status: 'idle' };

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
  listening: {
    label: 'Listening…',
    animation: 'listening',
  },
  thinking: {
    label: 'Thinking…',
    animation: 'thinking',
  },
  speaking: {
    label: 'Speaking…',
    animation: 'speaking',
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
