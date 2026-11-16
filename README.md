# Local-First Private AI Voice Assistant for Android

[![License: Apache-2.0](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](https://opensource.org/licenses/Apache-2.0)
[![Platform: Android](https://img.shields.io/badge/Platform-Android%2010%2B-green.svg)](https://developer.android.com)
[![TypeScript: Strict](https://img.shields.io/badge/TypeScript-Strict-blue.svg)](https://www.typescriptlang.org)
[![Zero Network Egress](https://img.shields.io/badge/Security-Zero%20Egress%20Guaranteed-red.svg)](./audit/privacy-audit.md)

An enterprise-grade, privacy-first, on-device AI voice assistant engineered to run 100% offline in Airplane Mode without external API keys, cloud fallbacks, or remote telemetry.

---

## Key Highlights

- **100% Local-First & Zero Egress**: Audio processing, Speech-to-Text (STT), Small Language Model (SLM) reasoning, Tool Execution, and Text-to-Speech (TTS) run entirely on physical Android silicon.
- **Sub-Second Voice Turnaround**: Streaming sentence chunking (`SentenceChunker`) feeds phonetically parsed clauses directly to on-device TTS with Time-to-First-Audio (TTFA) target $\le 1200\text{ ms}$.
- **Hardware-Aware Acceleration**: Automatic detection and layer offloading hierarchy across Qualcomm Hexagon NPU (HTP), Adreno/Mali GPU (OpenCL/Vulkan), and CPU Vector Engines (ARM NEON).
- **Physical Human-in-the-Loop Security**: Tier 3 (communication, calls, SMS) and Tier 4 (destructive actions, file deletion) operations strictly require physical touch confirmation on `AgentActionCard`.
- **Clean Architecture**: Decoupled presentation, orchestration, AI runtime, domain logic, and native hardware abstractions.

---

## Architectural Pipeline

```text
 ┌──────────────┐     ┌──────────────┐     ┌──────────────┐
 │ Audio Capture│ ──> │ Lightweight  │ ──> │  Sherpa-ONNX │
 │ (16kHz PCM)  │     │ VAD Engine   │     │  Zipformer   │
 └──────────────┘     └──────────────┘     └──────┬───────┘
                                                  │ (Final Transcript)
 ┌──────────────┐     ┌──────────────┐            ▼
 │ Sherpa-ONNX  │ <── │ Sentence     │ <── ┌──────────────┐
 │ VITS / Piper │     │ Chunker      │     │  llama.cpp   │ <── Context &
 └──────┬───────┘     └──────────────┘     │  (GGUF Q4_K) │     Memory Vault
        │ (Audio Stream)                   └──────┬───────┘
        ▼                                         │ (Tool Intent)
 ┌──────────────┐                                 ▼
 │ AudioTrack   │                          ┌──────────────┐
 │ Playback     │                          │ Tool / Skill │
 └──────────────┘                          │ Execution    │
                                           └──────────────┘
```

---

## Supported Capabilities & Skills

The assistant includes 14 offline built-in skills and native device integrations:

1. **Notes**: Local note creation, full-text search, pinning, and deletion.
2. **Tasks & Reminders**: Local task planning with Android notification scheduling and snooze.
3. **Calendar**: Local event scheduling and conflict detection.
4. **Contacts & Direct Calling**: Contact name resolution and speakerphone-assisted dialing.
5. **SMS & WhatsApp Messaging**: Structured intent parsing with physical touch confirmation.
6. **Device Controls**: Flashlight, battery telemetry, volume, and settings navigation.
7. **Document Summarization**: Offline PDF text extraction and key takeaway extraction.
8. **Mathematical Calculator**: Safe local arithmetic and unit conversions.
9. **Private Memory Vault**: Encrypted declarative fact storage and semantic ranking.

---

## Repository Structure

```text
├── android/                    # Native Android project (Activities, JNI bindings, Manifest)
├── audit/                      # Complete 23-dossier engineering audit & scorecards
├── constants/                  # Model catalogs, design tokens, and system defaults
├── modules/
│   ├── expo-agent-tools/       # Native device automation bridge & notification listeners
│   └── expo-voice-service/     # Native foreground audio recorder & audio focus manager
├── plugins/                    # Expo config plugins (NDK filters, audio services)
├── src/
│   ├── engine/
│   │   ├── ai/                 # llama.cpp runtime, hardware acceleration detectors, model managers
│   │   ├── agent/              # Deterministic action parsers & intent routers
│   │   ├── memory/             # Encrypted memory vault & declarative fact retrieval
│   │   ├── orchestrator/       # AIOrchestrator, tool registry, and multi-step ReAct loops
│   │   ├── security/           # ConfirmationPolicy, PromptSanitizer, and BiometricSecurityService
│   │   ├── skills/             # 14 offline skill contracts
│   │   ├── storage/            # DatabaseClient, schema definitions, and migration engine
│   │   └── voice/              # VoiceSessionController, SentenceChunker, and barge-in state machines
│   ├── presentation/           # React Native UI screens, navigation, and accessibility
│   ├── shared/                 # Design tokens, theme hooks, and reusable atomic UI
│   └── state/                  # Zustand reactive stores (Settings, VoiceSession, Memory)
└── tests/                      # Unified automated test suites (Unit, Integration, Security)
```

---

## Developer Quickstart

### Prerequisites

- **Node.js**: $\ge 20.0.0$ (LTS recommended)
- **Java**: JDK 17
- **Android SDK**: API 34+ (NDK 26+)
- **Device**: Android 10+ (ARM64-v8a architecture required for native AI runtimes)

### Installation

```bash
# Clone the repository
git clone https://github.com/example/local-private-ai-voice-agent.git
cd local-private-ai-voice-agent

# Install dependencies
npm install
```

### Verification & Testing

```bash
# Run TypeScript compilation check
npm run typecheck

# Run ESLint across source and test directories
npm run lint

# Run full unified test suite (320+ unit & integration tests)
npm test

# Run backend download manager unit tests
npm run test:backend
```

### Running on Device / Emulator

```bash
# Start local Metro bundler
npm run start

# Build and run native Android development client
npm run android
```

---

## Security & Privacy Policy

1. **Zero Cloud Ingress / Egress**: No user prompt, speech audio, or conversation history is transmitted off-device.
2. **Encrypted Storage**: Conversation history and declarative memories are encrypted on-device via Android Keystore-backed AES-256-GCM.
3. **Human-in-the-Loop**: High-risk device mutations (calls, SMS, deletions) require physical touch approval on an `AgentActionCard`.
4. **Adversarial Prompt Sanitization**: Inputs are sanitized against ChatML, Llama-3, Gemma, and Mistral delimiter injection attacks via `PromptSanitizer`.

---

## Engineering Audit

A comprehensive, evidence-based engineering audit covering 16 technical dimensions is available in the [`audit/`](./audit/) directory:
- [Audit Executive Summary](./audit/executive-summary.md)
- [Quantitative Engineering Scorecard](./audit/engineering-scorecard.md)
- [Findings Register (100 Validated Issues)](./audit/findings-register.md)
- [Remediation Roadmap (P0–P3)](./audit/remediation-roadmap.md)
