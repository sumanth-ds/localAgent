# Native Bridge (Expo Modules API) Contracts

**Document ID:** DOC-API-002  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Native Bridge & JSI Systems Architect  
**Classification:** Interface Specification  
**Framework:** Expo SDK 58 (`expo@58.0.5`) | `expo-modules-core`  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Native Bridge Group | Full Expo Modules API TypeScript specifications for Voice, Inference, Tools, Storage, and Security. |

---

## 1. Expo Modules Interface Contracts

```typescript
// modules/expo-local-ai/src/ExpoLocalAi.types.ts
export interface ExpoLocalAiModule {
  loadModel(modelPath: string, contextSize: number, threads: number): Promise<boolean>;
  unloadModel(): Promise<void>;
  generateStream(prompt: string, temperature: number, maxTokens: number): void;
  cancelGeneration(): void;
  getModelStatus(): { isLoaded: boolean; modelId: string; memoryFootprintMb: number };
}

// modules/expo-voice-service/src/ExpoVoiceService.types.ts
export interface ExpoVoiceServiceModule {
  startWakeWordDetection(): Promise<boolean>;
  stopWakeWordDetection(): Promise<void>;
  startVoiceCapture(): Promise<void>;
  stopVoiceCapture(): Promise<void>;
  setMuted(muted: boolean): Promise<void>;
  getAudioMetrics(): { rms: number; peak: number };
}

// modules/expo-agent-tools/src/ExpoAgentTools.types.ts
export interface ExpoAgentToolsModule {
  executeTool(toolName: string, paramsJson: string): Promise<string>;
  getAvailableTools(): string;
  hasPermission(toolName: string): boolean;
  requestPermission(toolName: string): Promise<boolean>;
}
```
