# Voice Conversation Flow Specification & Operating Guide

## 1. Overview & Conversational Paradigms

This document defines the production hands-free conversation flow for the local-first Android Voice Assistant. It models natural conversational turn-taking inspired by modern hands-free assistants (Siri, Google Assistant), operating offline-first on top of React Native, Expo Modules, native Android AudioRecord, and local LLM runtime (`llama.rn`).

---

## 2. Conversation State Cycle

An active conversation follows an automatic re-arming loop:

```mermaid
stateDiagram-v2
    [*] --> IDLE
    IDLE --> LISTENING : TOUCH_MIC / ASSISTANT_INTENT
    LISTENING --> TRANSCRIBING : VAD_SPEECH_ENDPOINT
    TRANSCRIBING --> THINKING : STT_FINAL_TRANSCRIPT
    THINKING --> EXECUTING_TOOL : TOOL_INTENT_DETECTED
    EXECUTING_TOOL --> THINKING : TOOL_RESULT_VERIFIED
    THINKING --> SPEAKING : RESPONSE_SYNTHESIZED
    SPEAKING --> COOLDOWN : TTS_PLAYBACK_DONE
    COOLDOWN --> LISTENING : COOLDOWN_EXPIRED (Auto Re-arm)
    SPEAKING --> LISTENING : USER_BARGE_IN (Speech Detected)
    LISTENING --> IDLE : INACTIVITY_TIMEOUT / USER_CANCEL
```

### Automatic Multi-turn Re-arming
- In non-session single-turn operations, completion returns to `IDLE`.
- When an active session is started (e.g. mic activation or foreground service assist intent), `isSessionActive` is set to `true`.
- Upon TTS completion, the system transitions to `COOLDOWN` (1500ms jitter window) and then automatically re-enters `LISTENING`, restarting Android `SpeechRecognizer` / microphone capture without user intervention.

---

## 3. Full-Duplex Interruption & Barge-In

### Sequence
1. While in `SPEAKING` or `THINKING`, audio capture remains active or hardware AEC VoIP route remains open.
2. When the user speaks, `LightweightVad` or STT detects speech:
   - Emits `USER_BARGE_IN` / `onBargeInTriggered`.
   - `LocalTTSEngine.cancelStreamingSpeech()` silences native `AudioTrack` / `TextToSpeech` immediately.
   - Ongoing LLM / tool inference turns are cancelled via `AbortController` and generation token invalidation.
   - State returns to `LISTENING` without dropping the broader conversational context or wiping contextual memory.

---

## 4. Multi-Turn Context Resolution

The system maintains active task context in `IntentRouter.ts` through `AgentContextMemory`:
- **Entity memory:** Stores `previousApp`, `previousQuery`, `previousContact`, `previousPhone`, `previousAction`.
- **Ordinal and reference resolution:** Queries like *"play the first one"*, *"play it"*, *"open it"* resolve to the antecedent application target and parameters rather than launching a redundant search or general QA.
- **Context Refresh:** If an external UI state change occurs, observation state is updated prior to dependent action execution.

---

## 5. Architectural Boundaries

1. **LLM Isolation:** The LLM produces structured intent JSON only. It never invokes Android SDK methods directly.
2. **Deterministic Tools:** Tool routing passes through `IntentRouter.ts` and `AndroidActionExecutor.kt` via Expo Modules JSI bridge.
3. **Audio Ownership:** Microphone hardware is acquired once per session by `AudioCaptureManager.kt` or `SpeechRecognizer`, preventing audio focus collisions and resource leaks.
4. **TTS Singleton:** `LocalTTSEngine.getInstance()` is the sole playback owner across all orchestration layers.
