# -*- coding: utf-8 -*-
import os

BASE_DIR = r"E:\Freelancer\personalAssistance"

def write_doc(rel_path, content):
    full_path = os.path.join(BASE_DIR, rel_path)
    os.makedirs(os.path.dirname(full_path), exist_ok=True)
    with open(full_path, "w", encoding="utf-8") as f:
        f.write(content.strip() + "\n")
    print(f"Generated: {rel_path}")

# ==============================================================================
# SECTION 4: VOICE SYSTEM
# ==============================================================================

# 4.1 Wake-Word Architecture
write_doc("docs/04_voice_system/01_wake_word_architecture.md", """# Wake-Word Architecture & Keyword Spotting Specification

**Document ID:** DOC-VOICE-001  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Audio DSP & Keyword Spotting Engineer  
**Classification:** Voice Systems Specification  
**Engines Supported:** openWakeWord / Porcupine Micro-KWS  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Audio Systems Group | Formal specification of low-power continuous keyword spotting, circular buffering, and Android power compliance. |

---

## 1. High-Level Keyword Spotting Pipeline

The wake-word engine operates continuously in the background using minimal CPU cycles. It processes raw audio frames through a feature extractor and a lightweight neural classifier (e.g. TFLite / ONNX runtime quantized to 8-bit).

```text
┌────────────────────────────────────────────────────────────────────────┐
│                   CONTINUOUS WAKE-WORD PIPELINE                        │
├────────────────────────────────────────────────────────────────────────┤
│ 1. Android AudioRecord (16kHz, 16-bit Mono PCM, 80ms chunks)           │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ 1,280 samples / chunk
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│ 2. Circular Audio Ring Buffer (Holds rolling 2.5 seconds of audio)     │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Sliding Spectrogram Window
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│ 3. Mel-Spectrogram Feature Extractor (32 Mel bands, 10ms frame step)   │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Feature Tensors
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│ 4. Keyword Spotter Model (openWakeWord / Porcupine ONNX)               │
│    • Classification Threshold: Probability > 0.72                      │
│    • Refractory Lockout: 1,500ms following detection                   │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Wake Event Triggered
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│ 5. Trigger Transition: Fire Haptic, Emit Chime, Route Ring Buffer to STT│
└────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Resource & Power Budgeting
- **CPU Overhead:** $\\\\le 2.5\\\\%$ CPU utilization on a single LITTLE core (Cortex-A55).
- **RAM Overhead:** $< 22\\\\text{ MB}$ resident memory footprint for the KWS model and audio buffers.
- **Battery Drain:** $\\\\le 1.1\\\\%$ battery per hour in active listening mode on standard 4500mAh battery.

---

## 3. False Trigger Mitigation
- **Dual-Verification Window:** If the primary model detects the keyword with confidence between 0.65 and 0.78, a secondary 100ms verification slice is evaluated before audio chime emission.
- **Hardware Proximity Guard:** If the device proximity sensor indicates the phone is in a pocket or face-down, wake detection is temporarily suspended to prevent accidental activations.
""")

# 4.2 Audio Pipeline Specification
write_doc("docs/04_voice_system/02_audio_pipeline_specification.md", """# Audio Pipeline Specification

**Document ID:** DOC-VOICE-002  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Digital Signal Processing (DSP) Team  
**Classification:** Audio Subsystem Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Audio DSP Group | AudioRecord configuration, acoustic front-end (AEC, AGC, NS), and Silero-VAD integration. |

---

## 1. Acoustic Front-End Architecture

```text
Microphone
    ↓
Android AudioRecord (VOICE_RECOGNITION audio source)
    ↓
Android AcousticEchoCanceler (AEC) & NoiseSuppressor (NS)
    ↓
16kHz, 16-bit Mono Linear PCM Stream
    ↓
Silero-VAD Engine (Voice Activity Detection)
    ├── Speech Start Detected: Begin Recording Utterance
    └── Speech Silence (End-point > 450ms): Close Utterance & Dispatch to STT
```

---

## 2. Voice Activity Detection (Silero-VAD) Parameters
- **Frame Size:** 512 samples ($32\\\\text{ ms}$) at 16kHz.
- **Threshold for Speech Start:** Probability $\\\\ge 0.55$ over 3 consecutive frames.
- **Threshold for Speech End (Endpointing):** Probability $< 0.35$ for $\\\\ge 450\\\\text{ ms}$ consecutively.
- **Pre-Speech Buffer:** System keeps $300\\\\text{ ms}$ of audio prior to speech start to prevent clipping initial consonants (e.g. /p/, /t/, /k/).
""")

# 4.3 Local STT Specification
write_doc("docs/04_voice_system/03_local_stt_specification.md", """# Local Speech-to-Text (STT) Specification

**Document ID:** DOC-VOICE-003  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Speech Recognition Systems Engineer  
**Classification:** STT Specification  
**Engines:** Whisper.cpp / Sherpa-ONNX  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Speech Technology Group | Whisper.cpp integration, streaming audio decoding, and Word Error Rate (WER) targets. |

---

## 1. Engine Comparison & Deployment Strategy

| Engine Variant | Weight Size | RAM Footprint | RTF (Real-Time Factor) | Clean WER | Background Noise WER |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Whisper-tiny.en (Q5_1)** | 42 MB | ~110 MB | 0.18 (5.5x faster than real-time)| ~9.2% | ~14.8% |
| **Whisper-base.en (Q5_1)** | 85 MB | ~195 MB | 0.38 (2.6x faster than real-time)| ~6.8% | ~11.1% |
| **Sherpa-ONNX Zipformer**  | 65 MB | ~140 MB | 0.12 (8.3x faster than real-time)| ~8.4% | ~13.5% |

### Baseline Selection:
- `Whisper-tiny.en` (quantized in `Q5_1`) is deployed as the universal default for all devices, offering an optimal balance of latency, memory, and transcription accuracy.

---

## 2. Transcription Execution Flow
1. Audio frames collected between VAD Speech Start and Speech Endpoint are packaged into a normalized float array.
2. The Whisper encoder evaluates the spectrogram; the autoregressive decoder evaluates tokens until `[<|endoftext|>]` is emitted.
3. Post-processing cleans common transcription artifacts (repeated filler words, hallmarked hallucinations like "Thank you for watching").
""")

# 4.4 Local TTS Specification
write_doc("docs/04_voice_system/04_local_tts_specification.md", """# Local Text-to-Speech (TTS) Specification

**Document ID:** DOC-VOICE-004  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Speech Synthesis & Audio Systems Engineer  
**Classification:** TTS Specification  
**Engines:** Android TextToSpeech API / Piper Neural Offline TTS  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Audio Systems Group | Dual-engine synthesis, sentence streaming chunker, and AudioTrack playback queue. |

---

## 1. Dual-Engine Synthesis Architecture

```text
LLM Token Stream
    ↓
Sentence Boundary Chunker (. ! ? \\n)
    ↓
Synthesis Dispatcher
    ├── Engine A: Android Native TextToSpeech Engine (Default, Zero Memory)
    └── Engine B: Piper Neural TTS (High-Fidelity ONNX Voices, 60MB RAM)
    ↓
AudioTrack PCM Buffer Playback
```

---

## 2. Sentence-Piped Low-Latency Playback
Rather than waiting for the complete LLM response to finish generating before speaking, the **Sentence Boundary Chunker** splits streamed tokens as soon as terminal punctuation is detected:

$$\\\\text{Perceived Audio Latency} \\\\le \\\\text{Time-To-First-Sentence} + \\\\text{TTS Chunk Synthesis Time} \\\\approx 450\\\\text{ ms} + 180\\\\text{ ms} = 630\\\\text{ ms}$$

Audio synthesis of Sentence $N+1$ executes in parallel while Sentence $N$ is playing through the device speaker, achieving smooth, continuous speech playback.
""")

# 4.5 Voice Conversation State Machine
write_doc("docs/04_voice_system/05_voice_conversation_state_machine.md", """# Voice Conversation State Machine

**Document ID:** DOC-VOICE-005  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** State Systems & UX Flow Engineer  
**Classification:** Formal State Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | UX & State Systems Group | Formal FSM transition matrix, state definitions, barge-in protocol, and error recovery. |

---

## 1. Finite State Machine (FSM) Diagram

```mermaid
stateDiagram-v2
    [*] --> IDLE
    IDLE --> LISTENING: Wake Word / Touch Mic
    LISTENING --> TRANSCRIBING: VAD Silence Endpoint
    TRANSCRIBING --> THINKING: Text Transcribed
    THINKING --> EXECUTING_TOOL: Tool JSON Emitted
    EXECUTING_TOOL --> THINKING: Tool Result Received
    THINKING --> SPEAKING: Token Stream Ready
    SPEAKING --> LISTENING: Follow-up Turn Expected
    SPEAKING --> IDLE: Turn Completed
    
    SPEAKING --> LISTENING: User Barge-In (Speaks)
    LISTENING --> IDLE: Inactivity Timeout (5s)
    THINKING --> ERROR: Execution Timeout (6s)
    ERROR --> IDLE: Error Spoken
```

---

## 2. State Transition Matrix

| Current State | Event Trigger | Next State | Actions Executed |
| :--- | :--- | :--- | :--- |
| `IDLE` | `WAKE_WORD_DETECTED` | `LISTENING` | Play chime, fire haptic, open VAD window |
| `LISTENING` | `VAD_SPEECH_ENDPOINT` | `TRANSCRIBING` | Stop mic record, dispatch audio to Whisper |
| `TRANSCRIBING` | `TRANSCRIPTION_SUCCESS` | `THINKING` | Feed text to Orchestrator, query memory |
| `THINKING` | `TOOL_CALL_DETECTED` | `EXECUTING_TOOL` | Validate schema, check security tier |
| `EXECUTING_TOOL`| `TOOL_COMPLETED` | `THINKING` | Inject result into prompt, resume LLM |
| `THINKING` | `FIRST_SENTENCE_READY` | `SPEAKING` | Dispatch chunk to TTS, begin audio stream |
| `SPEAKING` | `USER_BARGE_IN` | `LISTENING` | Mute TTS AudioTrack, abort LLM thread |
""")

# 4.6 Voice Performance & Battery Specification
write_doc("docs/04_voice_system/06_voice_performance_and_battery_specification.md", """# Voice Performance & Battery Specification

**Document ID:** DOC-VOICE-006  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Android Performance & Power Engineering Group  
**Classification:** Performance Benchmark Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Performance & Power Group | Strict latency budgets, power profiling thresholds, and thermal governor mitigation. |

---

## 1. Strict Latency Budgets (Target: Perceived Voice Latency < 1.2s)

```text
┌────────────────────────────────────────────────────────────────────────┐
│                   TOTAL VOICE TURN LATENCY BUDGET                      │
├──────────────────────┬──────────────────────┬──────────────────────────┤
│ STAGE                │ BUDGET ALLOCATION    │ MEASUREMENT POINT        │
├──────────────────────┼──────────────────────┼──────────────────────────┤
│ VAD Endpointing      │ 350 - 450 ms         │ Silence to STT trigger   │
│ Whisper STT Decode   │ 280 - 400 ms         │ Audio array to Text      │
│ Memory Retrieval     │ 25 - 45 ms           │ Hybrid search query      │
│ LLM Time-To-First-Tok│ 250 - 350 ms         │ Prompt submit to Token 1 │
│ TTS First Chunk Synt │ 150 - 220 ms         │ First sentence to Audio  │
├──────────────────────┼──────────────────────┼──────────────────────────┤
│ TOTAL PERCEIVED TIME │ 1,055 - 1,465 ms     │ User stops speaking to   │
│                      │                      │ first audible speaker out│
└──────────────────────┴──────────────────────┴──────────────────────────┘
```

---

## 2. Power Consumption Profiles (4,500 mAh Battery)

| Operating State | Target Current Draw | Battery Consumption | Permissible Continuous Duration |
| :--- | :--- | :--- | :--- |
| **Deep Standby (No Wake)** | 8 - 14 mA | 0.2% / hour | Unlimited |
| **Background Wake Listening**| 35 - 55 mA | 1.0 - 1.3% / hour | 24+ hours |
| **Active Inference & Voice** | 420 - 680 mA | 9.0 - 14.5% / hour | Intermittent turns (~20-40 sec each) |

---

## 3. Thermal Throttling Mitigation Policies
- If Android OS reports `THERMAL_STATUS_SEVERE` ($> 45^\\\\circ\\\\text{C}$ on SoC):
  1. Reduce LLM inference thread count from 4 to 2.
  2. Disable high-fidelity neural TTS; fall back to Android System TTS.
  3. Increase VAD endpointing silence threshold to avoid rapid re-triggering.
""")

print("Section 4 generated successfully.")
