import type { ConversationStatus } from '../../types/voice';
import { useVoiceSessionStore } from '../../state/useVoiceSessionStore';

export type VoiceEvent =
  | 'ARM_ALWAYS_ON'
  | 'WAKE_CANDIDATE_FOUND'
  | 'VERIFICATION_STARTED'
  | 'VERIFICATION_FAILED'
  | 'WAKE_WORD_DETECTED'
  | 'TOUCH_MIC_PRESSED'
  | 'VAD_SPEECH_START'
  | 'VAD_SPEECH_ENDPOINT'
  | 'STT_TRANSCRIPTION_DONE'
  | 'LLM_FIRST_TOKEN'
  | 'TOOL_CALL_DETECTED'
  | 'TOOL_EXECUTION_DONE'
  | 'TTS_COMPLETED'
  | 'USER_BARGE_IN'
  | 'COOLDOWN_STARTED'
  | 'COOLDOWN_EXPIRED'
  | 'TIMEOUT_ERROR'
  | 'RESET';

export class VoiceStateMachine {
  private inactivityTimer: ReturnType<typeof setTimeout> | null = null;
  private isAlwaysOnMode = false;
  /**
   * FIX ISSUE-004: Track whether the user explicitly activated a session.
   * When true, TTS completion should re-arm LISTENING (continuous conversation)
   * rather than dropping to IDLE, regardless of isAlwaysOnMode.
   */
  private isSessionActive = false;

  setAlwaysOnMode(enabled: boolean) {
    this.isAlwaysOnMode = enabled;
  }

  /** Call when the user explicitly activates a session (mic press, wake word). */
  setSessionActive(active: boolean) {
    this.isSessionActive = active;
  }

  getCurrentState(): ConversationStatus {
    return useVoiceSessionStore.getState().status;
  }

  transition(event: VoiceEvent): ConversationStatus {
    const current = this.getCurrentState();
    let next: ConversationStatus = current;

    switch (current) {
      case 'IDLE':
        if (event === 'ARM_ALWAYS_ON') {
          next = 'ALWAYS_ON';
        } else if (event === 'WAKE_WORD_DETECTED' || event === 'TOUCH_MIC_PRESSED') {
          next = 'LISTENING';
          this.isSessionActive = true;
          this.startInactivityWatchdog(7000);
        }
        break;

      case 'ALWAYS_ON':
        if (event === 'WAKE_CANDIDATE_FOUND') {
          next = 'WAKE_CANDIDATE';
        } else if (event === 'WAKE_WORD_DETECTED' || event === 'TOUCH_MIC_PRESSED') {
          next = 'LISTENING';
          this.startInactivityWatchdog(7000);
        } else if (event === 'RESET') {
          next = 'IDLE';
        }
        break;

      case 'WAKE_CANDIDATE':
        if (event === 'VERIFICATION_STARTED') {
          next = 'VERIFYING';
        } else if (event === 'VERIFICATION_FAILED') {
          next = 'ALWAYS_ON';
        } else if (event === 'WAKE_WORD_DETECTED') {
          next = 'LISTENING';
          this.startInactivityWatchdog(7000);
        } else if (event === 'RESET') {
          next = 'IDLE';
        }
        break;

      case 'VERIFYING':
        if (event === 'WAKE_WORD_DETECTED') {
          next = 'LISTENING';
          this.startInactivityWatchdog(7000);
        } else if (event === 'VERIFICATION_FAILED') {
          next = 'ALWAYS_ON';
        } else if (event === 'RESET') {
          next = 'IDLE';
        }
        break;

      case 'LISTENING':
        if (event === 'VAD_SPEECH_ENDPOINT') {
          this.clearInactivityWatchdog();
          next = 'TRANSCRIBING';
        } else if (event === 'TIMEOUT_ERROR') {
          next = this.isAlwaysOnMode ? 'ALWAYS_ON' : 'IDLE';
        } else if (event === 'RESET') {
          next = 'IDLE';
        }
        break;

      case 'TRANSCRIBING':
        if (event === 'STT_TRANSCRIPTION_DONE') {
          next = 'THINKING';
        } else if (event === 'RESET') {
          next = 'IDLE';
        }
        break;

      case 'THINKING':
        if (event === 'TOOL_CALL_DETECTED') {
          next = 'EXECUTING_TOOL';
        } else if (event === 'LLM_FIRST_TOKEN') {
          next = 'SPEAKING';
        } else if (event === 'RESET') {
          next = 'IDLE';
        }
        break;

      case 'EXECUTING_TOOL':
        if (event === 'TOOL_EXECUTION_DONE') {
          next = 'SPEAKING';
        } else if (event === 'RESET') {
          next = 'IDLE';
        }
        break;

      case 'SPEAKING':
        if (event === 'USER_BARGE_IN') {
          // Interrupt speech immediately upon user talking
          next = 'LISTENING';
          this.startInactivityWatchdog(7000);
        } else if (event === 'TTS_COMPLETED') {
          // FIX ISSUE-004: When a session is explicitly active (user pressed mic or wake word),
          // always return to LISTENING for continuous conversation. Only drop to IDLE when
          // no active session exists (e.g., single-shot from notification or external trigger).
          if (this.isAlwaysOnMode) {
            next = 'COOLDOWN';
            this.startCooldownTimer(2000);
          } else if (this.isSessionActive) {
            next = 'COOLDOWN';
            this.startCooldownTimer(1500);
          } else {
            next = 'IDLE';
          }
        } else if (event === 'RESET') {
          this.isSessionActive = false;
          next = 'IDLE';
        }
        break;

      case 'COOLDOWN':
        if (event === 'COOLDOWN_EXPIRED') {
          // Re-arm to LISTENING if a session is active, otherwise go to ALWAYS_ON / IDLE
          if (this.isAlwaysOnMode) {
            next = 'ALWAYS_ON';
          } else if (this.isSessionActive) {
            next = 'LISTENING';
            this.startInactivityWatchdog(7000);
          } else {
            next = 'IDLE';
          }
        } else if (event === 'TOUCH_MIC_PRESSED' || event === 'WAKE_WORD_DETECTED') {
          next = 'LISTENING';
          this.startInactivityWatchdog(7000);
        } else if (event === 'RESET') {
          this.isSessionActive = false;
          next = 'IDLE';
        }
        break;

      case 'ERROR':
        if (event === 'RESET') {
          this.isSessionActive = false;
          next = 'IDLE';
        }
        break;
    }

    if (next !== current) {
      useVoiceSessionStore.getState().setStatus(next);
    }

    return next;
  }

  private startInactivityWatchdog(durationMs: number) {
    this.clearInactivityWatchdog();
    this.inactivityTimer = setTimeout(() => {
      this.transition('TIMEOUT_ERROR');
    }, durationMs);
  }

  private clearInactivityWatchdog() {
    if (this.inactivityTimer) {
      clearTimeout(this.inactivityTimer);
      this.inactivityTimer = null;
    }
  }

  private startCooldownTimer(durationMs: number) {
    setTimeout(() => {
      if (this.getCurrentState() === 'COOLDOWN') {
        this.transition('COOLDOWN_EXPIRED');
      }
    }, durationMs);
  }
}
