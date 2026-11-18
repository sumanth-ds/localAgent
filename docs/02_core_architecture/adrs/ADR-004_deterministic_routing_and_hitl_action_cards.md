# ADR-004: Deterministic Intent Routing & Human-in-the-Loop Confirmation

**Master Document ID:** DOC-ADR-004  
**Status:** Accepted  
**Date:** 2026-11-17  
**Author:** Agent Orchestration & Security Architect  
**Subsystem:** Orchestration & Security (`src/engine/orchestrator/`, `src/engine/security/`)

---

## 1. Context & Problem Statement

Initial documentation in `docs/03_ai_engine/06_agent_architecture.md` described an open-ended multi-step ReAct (Reasoning + Acting) loop where the on-device LLM generates recursive Thought $\rightarrow$ Action $\rightarrow$ Observation iterations.

On resource-constrained mobile hardware with small language models (0.5B to 3B parameters), unconstrained autonomous ReAct loops introduce severe failure modes:

1. **Latency Explosion**: Each LLM reasoning turn takes 1.5s to 4.0s. A 3-step ReAct loop exceeds 6 to 12 seconds, violating the sub-second voice responsiveness standard.
2. **Hallucination & Infinite Loops**: Small models frequently hallucinate invalid JSON tool syntax or enter circular reasoning loops when observing unexpected tool output.
3. **Severe Safety Risks**: Autonomous multi-step execution could trigger dangerous actions (sending SMS messages, deleting notes, making phone calls) without user consent.

---

## 2. Decision Drivers

1. **Sub-Second Voice Latency**: Fast, deterministic intent resolution for standard device automation commands (launch apps, toggle settings, take notes).
2. **Deterministic Safety & Zero Jailbreak Risk**: High-risk actions must never be triggered autonomously by LLM output alone.
3. **Physical Human-in-the-Loop Policy**: Tier 3 (communication) and Tier 4 (destructive mutations) actions must require physical screen touch approval on an `AgentActionCard`.
4. **Reliability on Small SLMs**: 0.5B–3B parameter models excel at single-turn structured parameter extraction but fail at complex multi-step reasoning.

---

## 3. Considered Options

1. **Unbounded Autonomous ReAct Loop**:
   - _Pros_: Flexible for complex research benchmarks.
   - _Cons_: Highly erratic on 0.5B–3B models, slow (>6s latency), dangerous safety vulnerabilities, high battery and thermal drain.
2. **Deterministic Intent Routing + Single-Turn Bounded LLM Extraction + Physical HITL**:
   - _Pros_:
     - Deterministic regex and semantic intent classification executes in <5ms for high-frequency commands (e.g. "open Chrome", "turn on flashlight").
     - Single-turn structured JSON extraction via LLM with strict parameter validation schemas.
     - Enforced `ConfirmationPolicy` requiring physical user touch on `AgentActionCard` for Tier 3/4 operations before tool invocation.
     - Total protection against prompt injection attacks (`PromptSanitizer`).
   - _Cons_: Cannot perform open-ended multi-step reasoning chains without explicit user approval between turns.

---

## 4. Decision Outcome

**Selected Option**: **Deterministic Intent Routing with Single-Turn Structured Parameter Extraction and Physical Human-in-the-Loop Confirmation**:

- Implemented in `src/engine/orchestrator/AIOrchestrator.ts`, `IntentRouter.ts`, and `ConfirmationPolicy.ts`.
- High-frequency device commands routed deterministically via `IntentRouter` without invoking the LLM.
- Conversational or complex requests routed through `NativeLlamaRuntime` with strict JSON grammar constraints.
- Tier 3/4 actions strictly require explicit physical touch confirmation via `AgentActionCard`; verbal confirmation alone is explicitly prohibited.

---

## 5. Consequences

### Positive:

- Voice turnaround latency reduced from >5000ms to <1200ms TTFA.
- Zero risk of unintended SMS dispatch, phone dialing, or data deletion from LLM hallucinations or prompt injections.
- 100% predictable, testable behavior across all 14 built-in skill contracts.

### Negative:

- Required updating `docs/03_ai_engine/06_agent_architecture.md` to accurately document single-turn deterministic routing and human-in-the-loop policies instead of autonomous ReAct loops (AUDIT-DOC-006).

### Neutral:

- Multi-step tasks are decomposed into sequential interactive dialogue turns where the user confirms intermediate actions.
