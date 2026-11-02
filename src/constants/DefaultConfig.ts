import type { ReasoningMode } from '../types/model';

export const DefaultConfig = {
  maxTokens: 512,
  temperature: 0.2,
  topP: 0.95,
  reasoningMode: 'AUTO' as ReasoningMode,
  wakeWordSensitivity: 0.65,
  speechRecognitionLanguage: '',
  // Default to false: OS-level / Push-to-Talk mode.
  // The app will not access the microphone when idle (no green dot, no background notification).
  wakeWordEnabled: false,
  tier2AutoApprove: true,
  tier3RequireBiometric: true,
  zeroEgressStrict: true,
};
