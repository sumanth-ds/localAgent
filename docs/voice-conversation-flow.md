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

---

## 6. Turn Latency Contract

Every stage below exists to keep time-to-first-audio (TTFA) under 1200 ms on a mid-range device.

### 6.1 Silent microphone transitions
Android's recognition service (the Google app on most devices) plays a start/stop earcon whenever a recognizer session opens or closes. `RecognizerIntent` exposes no switch for it, so `ExpoVoiceServiceModule.suppressRecognitionEarcons()` mutes `STREAM_SYSTEM`, `STREAM_NOTIFICATION` and `STREAM_MUSIC` for a short window around each transition and then restores the exact prior mute state.

- The media stream carries the earcon on most OEM builds, which is also the stream assistant speech uses.
- Media muting is therefore skipped while `TextToSpeech.isSpeaking` is true, and the native `speak` function restores all streams *before* `tts.speak()` so no utterance is ever silent.
- The mute state is restored on `OnDestroy`, so a crashed session cannot leave the device muted.

### 6.2 Recognizer reuse
`startRecognitionSession()` keeps a single `SpeechRecognizer` alive and only tears it down on unrecoverable errors. Recreating the recognizer per turn re-binds the recognition service (250–500 ms) and replays the start earcon.

### 6.3 Streaming response playback
`VoiceSessionController.handleFinalTranscript()` passes every LLM token to a `SentenceChunker`:

1. The first four complete words are spoken immediately (time-to-first-audio), while the rest of the answer is still generating.
2. Later fragments wait for sentence punctuation so speech sounds natural.
3. `RESPONSE_READY` is dispatched when the first chunk becomes audible, and the completed response only updates the visible transcript, never restarting playback.
4. Conversation-turn persistence (`startTurn` / `completeTurn`) runs in parallel and is never awaited on the response path.

### 6.4 Endpoint tuning
The recognizer is configured with a 600 ms minimum utterance length, a 1100 ms complete-silence window and an 800 ms possibly-complete window so a finished question is handed to the LLM quickly without cutting off natural pauses.
