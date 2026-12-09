# Agent Architecture & Reasoning Loops

**Document ID:** DOC-AI-006  
**Version:** 1.1.0  
**Status:** Approved / Engineering Reality Reconciled  
**Date:** 2026-11-18  
**Author:** Agent Systems Lead  
**Classification:** Agent Design Specification  
**Reference ADR:** [ADR-004](../02_core_architecture/adrs/ADR-004_deterministic_routing_and_hitl_action_cards.md)

---

## Document Revision History

| Version | Date       | Author              | Summary of Changes                                                                                                                                                                                           |
| :------ | :--------- | :------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1.0.0   | 2026-10-29 | Agent Systems Group | Multi-turn ReAct reasoning, step-by-step reflection, and tool result integration.                                                                                                                            |
| 1.1.0   | 2026-11-18 | Agent Systems Lead  | Reconciled codebase reality: documented deterministic intent routing, single-turn structured parameter extraction, and physical Human-in-the-Loop touch confirmations via `AgentActionCard` (AUDIT-DOC-006). |

---

## 1. Architectural Reality: Deterministic Routing vs ReAct Reasoning (AUDIT-DOC-006)

Early research specifications described an open-ended multi-step ReAct (Reasoning + Acting) loop where the on-device LLM generates recursive `Thought` $\rightarrow$ `Action` $\rightarrow$ `Observation` cycles.

In production on mobile devices with 0.5B to 3B parameter models, unconstrained ReAct loops introduce high latency (>6 seconds) and severe hallucination risks.

The production codebase implements a **Deterministic Intent Routing and Single-Turn Bounded Execution Engine** in `src/engine/orchestrator/AIOrchestrator.ts` and `IntentRouter.ts`:

```text
┌────────────────────────────────────────────────────────────────────────┐
│               PRODUCTION INTENT & EXECUTION PIPELINE                   │
├────────────────────────────────────────────────────────────────────────┤
│ 1. User Transcript Ingestion (Final Transcript from Sherpa-ONNX)       │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│ 2. Deterministic Intent Classifier (`IntentRouter.ts`)                 │
│    • Matches regex/keyword commands: App Launch, Device Toggles, Notes │
│    • Execution Latency: < 5ms (Zero LLM overhead)                      │
└───────────────────┬───────────────────────────────┬────────────────────┘
                    │ High-Confidence Match         │ Fallback / Complex
                    ▼                               ▼
┌──────────────────────────────────────┐  ┌──────────────────────────────┐
│ Direct Skill Execution               │  │ On-Device LLM Turn           │
│ (`CalculatorSkill`, `DeviceControl`) │  │ (`NativeLlamaRuntime`)       │
│ Single-turn immediate response       │  │ Structured JSON parameter    │
└───────────────────┬──────────────────┘  │ extraction with grammar      │
                    │                     └──────────────┬───────────────┘
                    │                                    │
                    ▼                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│ 3. Security Tier & Confirmation Gatekeeper (`ConfirmationPolicy.ts`)   │
│    • Tier 1 & 2 (Read-only / Safe): Auto-execute with voice feedback   │
│    • Tier 3 & 4 (Phone, SMS, Destructive): Prompt physical touch on    │
│      interactive `AgentActionCard` UI (Human-in-the-Loop mandatory)     │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│ 4. Single-Turn Synthesis & Voice Feedback                              │
│    Stream formatted natural language answer to `SentenceChunker` & TTS │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Multi-Step Execution via Interactive Dialogue Turns

Rather than granting an autonomous LLM unconstrained multi-step execution privileges, complex multi-action tasks are structured as interactive dialogue turns:

1. **Turn 1**: The assistant identifies the primary action, extracts parameters, and presents an interactive `AgentActionCard` on screen.
2. **User Confirmation**: The user physically reviews the target action (e.g., recipient phone number, message text) and taps "Confirm".
3. **Turn 2**: The tool executes natively, reports status, and the assistant speaks the outcome, optionally prompting for the next logical step.

---

## 3. Human-in-the-Loop Security Tiers

|    Tier    | Category               | Example Actions                             | Execution Policy                                                        |
| :--------: | :--------------------- | :------------------------------------------ | :---------------------------------------------------------------------- |
| **Tier 1** | Passive Information    | Battery level, weather, note search         | Automatic execution; no prompt                                          |
| **Tier 2** | Low-Impact Controls    | Flashlight toggle, volume adjustment        | Automatic execution with voice earcon                                   |
| **Tier 3** | Personal Communication | Outgoing phone call, SMS dispatch, WhatsApp | **Mandatory physical touch confirmation** on `AgentActionCard`          |
| **Tier 4** | Destructive Mutations  | Delete note, clear history, uninstall app   | **Mandatory physical touch confirmation** with biometric step-up option |
