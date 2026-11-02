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
  private inactivityTimer: NodeJS.Timeout | null = null;
  private isAlwaysOnMode = false;

  setAlwaysOnMode(enabled: boolean) {
    this.isAlwaysOnMode = enabled;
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
          if (this.isAlwaysOnMode) {
            next = 'COOLDOWN';
            this.startCooldownTimer(2000);
          } else {
            next = 'IDLE';
          }
        } else if (event === 'RESET') {
          next = 'IDLE';
        }
        break;

      case 'COOLDOWN':
        if (event === 'COOLDOWN_EXPIRED') {
          next = this.isAlwaysOnMode ? 'ALWAYS_ON' : 'IDLE';
        } else if (event === 'TOUCH_MIC_PRESSED' || event === 'WAKE_WORD_DETECTED') {
          next = 'LISTENING';
          this.startInactivityWatchdog(7000);
        } else if (event === 'RESET') {
          next = 'IDLE';
        }
        break;

      case 'ERROR':
        if (event === 'RESET') {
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
