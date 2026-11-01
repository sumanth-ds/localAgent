import type { ReasoningMode } from '../types/model';

export const DefaultConfig = {
  maxTokens: 512,
  temperature: 0.2,
  topP: 0.95,
  reasoningMode: 'AUTO' as ReasoningMode,
  wakeWordSensitivity: 0.65,
  speechRecognitionLanguage: '',
  // User requested hands-free Hey Agent wake as the first-run default.
  // Android still requires RECORD_AUDIO permission and shows its mic indicator.
  wakeWordEnabled: true,
  tier2AutoApprove: true,
  tier3RequireBiometric: true,
  zeroEgressStrict: true,
};
