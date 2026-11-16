# AI Agent Orchestration Standards

## 1. Architectural Separation of Orchestration Responsibilities

The AI orchestrator must **never** be implemented as a monolithic God class. Orchestration must be decomposed into dedicated, testable sub-components with distinct boundaries:

```text
┌──────────────────────────────────────────────────────────────┐
│                    AI Orchestration Engine                   │
├─────────────────┬───────────────────┬────────────────────────┤
│ Intent Router   │ Task Planner      │ Context & Memory       │
│ Determines fast-│ Decomposes tasks  │ Assembles history,     │
│ path vs tool vs │ into step graph   │ system prompt & memory │
│ direct chat     │ (ReAct loop)      │ retrieval chunks       │
├─────────────────┼───────────────────┼────────────────────────┤
│ Tool Registry   │ Execution Engine  │ Policy & Safety Engine │
│ Validates Zod   │ Executes actions, │ Confirms high-risk ops,│
│ schemas, access │ manages timeouts, │ enforces permission &  │
│ permissions     │ retries & errors  │ rate boundaries        │
└─────────────────┴───────────────────┴────────────────────────┘
```

---

## 2. Intent Recognition & Fast-Path Routing

### Fast-Path vs. LLM-Assisted Routing
Not every user prompt requires an expensive 3B-parameter LLM inference pass:
1. **Rule / Regex / Keyword Fast Path**:
   - Exact command patterns (e.g., "turn on flashlight", "stop", "volume up", "open settings") must resolve immediately through the intent router without invoking the LLM.
   - Latency saving: 50ms vs 1200ms.
2. **Deterministic Tool Routing**:
   - Prompts matching high-confidence intents route directly to the designated tool with structured parameter extraction.
3. **LLM Function Calling**:
   - Complex, multi-turn, or conversational requests feed the LLM with the active tool manifests.

---

## 3. Tool Definition, Schema Validation & Normalization

### Strict Zod Schema Contracts
Every tool registered in `ToolRegistry` must define an immutable JSON Schema or Zod contract:

```typescript
// Standard Tool Definition Pattern
export interface IAgentTool<TInput, TOutput> {
  name: string;
  description: string;
  parameters: z.ZodSchema<TInput>;
  requiresUserConfirmation: boolean;
  requiredPermissions: string[];
  execute(params: TInput, context: ExecutionContext): Promise<TOutput>;
}
```

### Tool Call Normalization (`ToolCallNormalizer`)
Small local models (1B–3B parameters) frequently output malformed JSON or markdown-fenced code blocks (e.g., ````json {"tool": ...} ```` or trailing commas).
- **Rule**: Never pass raw LLM text directly to `JSON.parse()`.
- Use `ToolCallNormalizer` to:
  1. Strip markdown code fences.
  2. Parse relaxed JSON (handling single quotes, unquoted keys, trailing commas).
  3. Validate against the tool's Zod schema.
  4. Emit a clear schema correction prompt back to the model if validation fails, rather than crashing.

---

## 4. ReAct Execution Loops & Infinite Loop Prevention

To prevent runaway agent loops, uncontrolled recursion, or infinite tool calling:

### Non-Negotiable Execution Constraints
1. **Maximum Iteration Budget**:
   - Hard limit of `maxSteps = 3` for mobile on-device reasoning.
   - If an agent reaches Step 3 without reaching a final response, it must stop and request user clarification.
2. **Cycle & Duplicate Detection**:
   - If the agent calls the exact same tool with identical arguments twice in a single session, the loop must terminate immediately with an error.
3. **Timeout Enforcement**:
   - Every individual tool execution must be wrapped in an `AbortSignal` with a strict timeout (e.g., max 5000ms for local device automation, max 10000ms for I/O).
4. **Idempotency**:
   - Tools that modify state (e.g., sending SMS, creating calendar events, deleting notes) must generate an idempotency key to prevent accidental duplicate actions upon retry.

---

## 5. Security & Permission Boundaries (Human-in-the-Loop)

### Risk Classification Matrix

| Action Level | Description | Examples | Enforcement Policy |
| :--- | :--- | :--- | :--- |
| **Tier 1: Read-Only** | Low-risk queries | Battery status, current time, reading notes | Auto-execute without confirmation. |
| **Tier 2: Reversible Change** | Low impact modifications | Toggling flashlight, setting timer, adjusting volume | Auto-execute with visual feedback. |
| **Tier 3: External / Communication** | Actions affecting external parties | Sending SMS, placing phone call | **Requires explicit touch confirmation modal**. |
| **Tier 4: Destructive / Permanent** | Permanent data loss | Deleting contacts, wiping history, formatting data | **Requires touch confirmation + biometric/PIN**. |

### Voice-Only Safe Execution Rule
Voice confirmation alone (saying "yes") is **insufficient** for Tier 3 and Tier 4 operations on Android due to ambient noise, voice spoofing, or hallucinated confirmations. High-risk actions must require a physical screen tap on a system confirmation dialog (`AgentActionCard` / `ConfirmationModal`).

---

## 6. Context Construction & Conversation History

### Sliding Window Strategy
To maintain low latency and avoid context overflow:
1. **Pinned System Prompt**: Keep the base system instructions pinned at index 0.
2. **Injected Tool Schemas**: Dynamically inject only schemas relevant to the user's permissions or current category.
3. **Sliding Memory Window**: Retain the last `K` turns (e.g., last 6 turns).
4. **Semantic Memory Injection**: Retrieve relevant long-term memory facts via local semantic search and inject them into the system prompt as a concise `<memory_context>` block.

---

## 7. Cancellation & Interruption (Barge-In)

Mobile voice interaction requires real-time interruption handling:
1. When user speech is detected by VAD while the agent is executing an LLM generation or TTS playback:
   - Immediately abort the LLM generation via `AbortController`.
   - Cancel the audio output queue and mute speaker playback within **< 50ms**.
   - Transition state machine to `LISTENING`.
   - Discard partially generated responses; do not append unfinished sentences to conversation history.

---

## 8. Anti-Patterns & Mistakes to Avoid

| Anti-Pattern | Danger | Correct Implementation |
| :--- | :--- | :--- |
| **Unbounded While-Loop** | Infinite LLM inference, battery drain, device freeze. | Strict `maxSteps = 3` counter with hard break. |
| **Direct JSON.parse() on LLM Output** | Crashes on markdown fences or relaxed syntax. | Use `ToolCallNormalizer` + Zod schema validation. |
| **Executing Sensitive Tools by Voice Alone** | Accidental SMS or data deletion via voice misrecognition. | Force physical touch confirmation for Tier 3/4 tools. |
| **Calling All Tools in Global System Prompt** | Wastes 1000+ context tokens on unused tools. | Dynamically register and filter tools per category. |
| **Monolithic Orchestrator File** | 2000-line unmaintainable file with mixed concerns. | Decompose into Router, Planner, Normalizer, and Registry. |

---

## 9. Verification & Compliance Checklist

- [ ] Is every tool strictly defined with a Zod schema?
- [ ] Are Tier 3 and Tier 4 tools blocked until physical user confirmation is received?
- [ ] Does the agent loop have a hard cap on iterations (`maxSteps <= 3`)?
- [ ] Does user barge-in immediately cancel in-flight LLM calls and mute audio?
- [ ] Are duplicate tool invocations detected and aborted?
