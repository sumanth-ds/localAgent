# Engineering Audit Report: Agent Orchestration Pipeline, Tool Execution, and Safety Boundaries

**Target System**: Local-First Private AI Voice Agent (`local-private-ai-voice-agent` v1.0.0)  
**Audit Dimension**: Agent Orchestration, Intent Routing, Task Planning, Function Calling, ReAct Loops, and Human-in-the-Loop Safety  
**Date**: 2026-11-16  
**Auditor**: Principal AI Agent Orchestration Architect & Application Security Engineer (`worker_audit_m2`)  
**Standard Reference**: `.agents/skills/software-engineering-standards/references/03_agent_orchestration_standards.md`  
**Classification**: Architecture, Concurrency, and Security Diagnostic  

---

## 1. Executive Summary

This audit evaluates the agent orchestration pipeline of the Local-First Private AI Voice Agent. Orchestration represents the central cognitive coordinator of the application—governing how user speech and text inputs are parsed, routed, decomposed into actionable tasks, executed through local device tools, and returned as natural spoken/displayed responses.

Our forensic investigation evaluated the implementation against standard `03_agent_orchestration_standards.md`. We discovered that while the repository possesses sophisticated building blocks (fast-path deterministic parsers, Zod tool schemas, input sanitizers, and biometric security locks), the core orchestration architecture suffers from **fundamental structural and safety defects**:
1. **Architectural Schism (Two Competing Orchestrators)**: The repository maintains two parallel, uncoordinated orchestration systems: `AIOrchestrator.ts` (connecting to `NativeLlamaRuntime`) and `VoiceAgentOrchestrator.ts` (connecting to `InferenceManager`).
2. **Multiple Module-Scope Instantiations**: `new AIOrchestrator()` is instantiated in 4 separate files at module scope rather than following a single coordinated singleton or React Context pattern, resulting in disjointed execution states, redundant tool registrations, and broken cancellation propagation.
3. **Absence of Multi-Step ReAct Reasoning**: `AIOrchestrator.ts` executes single-turn tool calls and immediately returns hardcoded template strings. **Tool execution observations are never fed back into the LLM**, rendering multi-step task decomposition and cognitive synthesis impossible.
4. **Verbal Confirmation Security Vulnerability**: High-risk operations (Tier 3 communication actions such as sending SMS or WhatsApp messages) can be confirmed and executed via voice input ("yes", "confirm"), directly violating the non-negotiable physical touch requirement on `AgentActionCard`.

**Overall Agent Orchestration Maturity Score**: **52 / 100** (Heavy architectural duplication, pseudo-chaining via regex, missing ReAct loops, and serious voice-confirmation safety gaps).

---

## 2. Audit Scope & Inspection Targets

| Module / Component | File Path | Lines | Role / Scope |
| :--- | :--- | :--- | :--- |
| **AI Orchestrator** | `src/engine/orchestrator/AIOrchestrator.ts` | 936 lines | Main orchestrator used by HomeScreen and Chat |
| **Voice Agent Orchestrator** | `src/engine/agent/VoiceAgentOrchestrator.ts` | 222 lines | Parallel orchestrator used by ConversationPipeline |
| **Tool Registry** | `src/engine/tools/ToolRegistry.ts` | 248 lines | Singleton tool store & Zod schema registry |
| **Tool Call Normalizer** | `src/engine/orchestrator/ToolCallNormalizer.ts` | 134 lines | JSON parser & ChatML fence stripper |
| **Intent Router** | `src/engine/agent/IntentRouter.ts` | 185 lines | Fast-path regex & keyword intent dispatcher |
| **Deterministic Action Parser** | `src/engine/agent/DeterministicActionParser.ts` | 290 lines | Zero-latency device automation intent parser |
| **Agent Action Store** | `src/state/useAgentActionStore.ts` | 180 lines | Pending confirmation state store |

---

## 3. Detailed Forensic Observations & Analysis

### 3.1 The Dual-Orchestrator Architecture Schism

The codebase maintains two competing orchestrator classes that duplicate responsibilities without shared coordination:

```
                  ┌──────────────────────────────────────────────┐
                  │           User Speech / Text Input           │
                  └───────┬──────────────────────────────┬───────┘
                          │                              │
         Used by HomeScreen / Chat       Used by VoiceAssistantScreen
                          ▼                              ▼
             ┌─────────────────────────┐    ┌─────────────────────────┐
             │    AIOrchestrator       │    │ VoiceAgentOrchestrator  │
             │(src/engine/orchestrator)│    │   (src/engine/agent)    │
             └────────────┬────────────┘    └────────────┬────────────┘
                          │                              │
                          ▼                              ▼
             ┌─────────────────────────┐    ┌─────────────────────────┐
             │   NativeLlamaRuntime    │    │    InferenceManager     │
             │   (llama.rn / GGUF)     │    │      (HAL Backend)      │
             └─────────────────────────┘    └─────────────────────────┘
```

1. **System A (`AIOrchestrator.ts`)**:
   - Manages: `ToolRegistry`, `PromptSanitizer`, `MemoryEngine`, `ContextManager`, `SentenceChunker`, `LocalTTSEngine`, and `SkillRegistry`.
   - Connected to: `NativeLlamaRuntime` (the real on-device GGUF inference engine).
   - Used by: `HomeScreen.tsx` (via `useVoiceAssistant.ts`) and `ChatScreen.tsx` (via `useChatConversation.ts`).
2. **System B (`VoiceAgentOrchestrator.ts`)**:
   - Manages: `InferenceManager.getInstance()`, `DeterministicActionParser`.
   - Connected to: `InferenceManager.ts` (which does **not** route through `NativeLlamaRuntime.ts`).
   - Used exclusively by: `ConversationPipeline.ts` and `VoiceAssistantScreen.tsx`.

**Impact**: Changes to skills, security tiers, or prompt sanitization in `AIOrchestrator` do not apply to `VoiceAgentOrchestrator`. Users navigating between `HomeScreen` and `VoiceAssistantScreen` experience completely different agent logic, tool capabilities, and performance behaviors.

---

### 3.2 Uncoordinated Module-Scope Instantiation of `AIOrchestrator`

Investigation reveals that `AIOrchestrator` is not managed as a singleton or provided through a dependency injection container. Instead, `new AIOrchestrator()` is invoked at top-level module scope across multiple files:

1. `src/features/chat/hooks/useChatConversation.ts` (line 17):
   ```typescript
   const orchestrator = new AIOrchestrator();
   ```
2. `src/features/voice/hooks/useVoiceAssistant.ts` (line 14):
   ```typescript
   const orchestrator = new AIOrchestrator();
   ```
3. `src/presentation/navigation/AppNavigator.tsx` (line 25):
   ```typescript
   const overlayOrchestrator = new AIOrchestrator();
   ```
4. `src/state/useLLMHealthStore.ts` (line 46):
   ```typescript
   const orchestrator = new AIOrchestrator();
   ```

#### Harmful Consequences of This Anti-Pattern:
- **Redundant Tool Registrations**: In `AIOrchestrator`'s constructor (lines 81–86):
  ```typescript
  constructor() {
    this.toolRegistry.registerTool(AlarmTool);
    this.toolRegistry.registerTool(DeviceStatusTool);
    this.toolRegistry.registerTool(TorchTool);
    this.toolRegistry.registerTool(NotesTool);
    this.toolRegistry.registerTool(CalendarTool);
    this.toolRegistry.registerTool(DeleteEventTool);
  ...
  ```
  Since `ToolRegistry` is a singleton (`ToolRegistry.getInstance()`), each module instantiation re-registers and re-validates the entire tool registry multiple times during application startup.
- **Independent Uncoordinated `AbortController`s**: `this.activeTurnController` and `this.turnVersion` exist independently on each orchestrator instance. If a user interrupts a voice turn originating from `useVoiceAssistant`, calling `interruptForBargeIn()` on `overlayOrchestrator` or `useChatConversation` has zero effect on the in-flight generation.
- **Multiple `LocalTTSEngine` Instances**: Each `AIOrchestrator` creates `private tts = new LocalTTSEngine()`, causing duplicate audio queue pumpers and potential playback overlap.

---

### 3.3 Absence of Multi-Step ReAct Reasoning Loop

Standard `03_agent_orchestration_standards.md` Section 4 mandates:
> "ReAct Execution Loops: The agent must support iterative Thought → Action → Observation → Thought loops (up to maxSteps = 3) to solve multi-step problems."

#### Forensic Analysis of `AIOrchestrator.ts`:
In `AIOrchestrator.ts` lines 730–832:
1. The orchestrator extracts a tool call from the LLM completion: `const toolCall = this.extractToolCall(fullText)`.
2. It executes the tool: `const result = await this.toolRegistry.execute(toolCall, ...)`.
3. Once executed, instead of feeding `result` back to the model as an observation, it immediately enters a hardcoded string switch:
   ```typescript
   // Lines 790-827
   let confirmationMsg = '';
   if (toolCall.tool === 'get_battery') {
     const resObj = typeof result === 'string' ? JSON.parse(result) : result;
     confirmationMsg = `Your device battery is currently at ${resObj.batteryLevel}%...`;
   } else if (toolCall.tool === 'set_alarm') {
     confirmationMsg = `Alarm set for ${toolCall.params.hour ?? 0}:${formattedMinutes}...`;
   } else if (toolCall.tool === 'toggle_torch') {
     confirmationMsg = `Flashlight is now turned ${isEnabled ? 'ON' : 'OFF'}.`;
   } else if (toolCall.tool === 'create_note') {
     confirmationMsg = result?.message || `Saved note "${toolCall.params.title}": ${toolCall.params.content}`;
   } else if (toolCall.tool === 'create_calendar_event') {
     confirmationMsg = result?.message || `Event "${toolCall.params.title}" added to your local calendar.`;
   } else if (toolCall.tool === 'delete_calendar_event') {
     confirmationMsg = result?.message || `Calendar event "${toolCall.params.eventId}" deleted.`;
   } else if (toolCall.tool === 'save_memory') {
     confirmationMsg = `Remembered: "${toolCall.params.fact}".`;
   } else {
     confirmationMsg = result?.message || `Action completed: ${toolCall.tool.replace(/_/g, ' ')}.`;
   }

   session.resetStreamingResponse();
   session.appendStreamingResponse(confirmationMsg);
   this.speakIfVoice(confirmationMsg, isVoiceInput, session);
   return confirmationMsg;
   ```
4. **Conclusion**:
   - There is **no iteration**. `maxSteps` is always 1.
   - The LLM never sees what the tool returned. If the user asks: *"Check my battery and tell me if I should charge before leaving"*, the tool executes `get_battery`, returns `18%`, and the orchestrator immediately displays *"Your device battery is currently at 18%"* without answering the user's actual question!
   - Multi-step queries like *"Search my notes for Alice's phone number and draft a text to her"* are completely impossible.

#### Pseudo-Chaining via Hardcoded Regex
Lines 530–541 of `AIOrchestrator.ts` attempt to simulate chaining:
```typescript
// Handle multi-step chained workflow (e.g., "...and remind me tomorrow at 8 AM")
if (res.success && sanitized.toLowerCase().includes('and remind me') && intent.skillId !== 'reminders') {
  const remMatch = sanitized.match(/and remind me\s*(?:to\s*)?(.*?)(?:\s+(?:at|in|tomorrow)\s+(.*))?$/i);
  const remTitle = remMatch ? remMatch[1].trim() : 'Follow-up';
  const remTime = remMatch && remMatch[2] ? remMatch[2].trim() : 'at 8 AM tomorrow';
  const remRes = await SkillRegistry.getInstance().executeSkill('reminders', 'create', {
    title: remTitle,
    dueTime: remTime,
  }, { sessionId: `chain-${Date.now()}`, timestamp: Date.now(), isConfirmedByUser: false, signal });
  if (signal.aborted) return '';
  finalMessage += `\n\n⏰ ${remRes.message}`;
}
```
- **Analysis**: Chaining is implemented as an ad-hoc regex hack targeting the specific substring `'and remind me'`. Any other chained request (e.g., *"and save that to notes"*, *"and send an email"*, *"and turn on the light"*) is completely ignored. This is not autonomous agent orchestration; it is a hardcoded facade.

---

### 3.4 Verbal Confirmation Risk Bypassing Physical Touch

Standard `03_agent_orchestration_standards.md` Section 5 establishes the **Voice-Only Safe Execution Rule**:
> "Voice confirmation alone (saying 'yes') is insufficient for Tier 3 and Tier 4 operations on Android due to ambient noise, voice spoofing, or hallucinated confirmations. High-risk actions must require a physical screen tap on a system confirmation dialog (`AgentActionCard` / `ConfirmationModal`)."

#### Forensic Evidence in `AIOrchestrator.ts`:
Lines 185–204:
```typescript
const pendingActionStore = useAgentActionStore.getState();
const pendingAction = pendingActionStore.pendingAction;
const confirmationReply = classifyConfirmationReply(sanitized);
if (pendingAction && confirmationReply) {
  if (confirmationReply === 'confirm') {
    const executed = await pendingActionStore.executePendingAction(pendingAction.id);
    const result = useAgentActionStore.getState().activeAction;
    const message = executed
      ? `Confirmed. ${pendingAction.title} completed.`
      : result?.errorMessage || `I could not complete ${pendingAction.title}.`;
    session.appendStreamingResponse(message);
    this.speakIfVoice(message, isVoiceInput, session);
    return message;
  }
  pendingActionStore.cancelPendingAction(pendingAction.id);
  const message = 'Cancelled. No action was performed.';
  session.appendStreamingResponse(message);
  this.speakIfVoice(message, isVoiceInput, session);
  return message;
}
```
- **The Security Flaw**:
  1. Suppose an action is staged in `pendingActionStore` (e.g. `whatsapp.send_message` or `phone.call` or `sms.send`).
  2. The next incoming utterance (whether from a microphone listening session or background speech) is passed into `processUtterance(userInput, ..., isVoiceInput = true)`.
  3. `classifyConfirmationReply(sanitized)` matches verbal words: "yes", "confirm", "do it", "sure", "proceed".
  4. If matched, `pendingActionStore.executePendingAction(pendingAction.id)` is immediately invoked and executed!
  5. **Risk Vector**: A television, radio broadcast, nearby person, or acoustic reflection saying "yes" or "confirm" will execute a Tier 3 communication tool (sending messages or initiating phone calls) without the user ever touching their device screen!

---

### 3.5 Intent Routing & Tool Schema Normalization

#### Fast-Path Routing Capabilities
- `DeterministicActionParser.ts` (lines 70–290) and `IntentRouter.ts` provide high-speed, zero-latency regex matching for system automation commands:
  - App launches: "open chrome", "launch whatsapp" -> `OPEN_APP`.
  - Device toggles: "turn on flashlight", "disable torch" -> `TOGGLE_TORCH`.
  - System settings: "open wifi settings" -> `OPEN_SETTINGS`.
  - Volume/Brightness adjustments -> immediate native platform dispatch.
- **Evaluation**: This fast path successfully avoids invoking the 1B–3B parameter LLM for trivial commands, reducing response latency from ~1200ms to < 10ms.

#### Tool Definition & Parameter Normalization
- `ToolRegistry.ts` (lines 40–120) enforces Zod schema validation for all registered tools.
- `ToolCallNormalizer.ts` (lines 14–80) handles common edge cases from small local models (e.g. Qwen 2.5 0.5B, SmolLM2):
  - Strips markdown code fences (````json ... ````).
  - Normalizes single-quoted JSON and unquoted object keys.
  - Fixes trailing commas before calling `JSON.parse()`.
- **Evaluation**: The tool validation and normalization subsystem is well-engineered and resilient against typical local LLM syntax anomalies.

---

### 3.6 Biometric Gating & Permission Boundary Evaluation

In `AIOrchestrator.ts` lines 206–215:
```typescript
const isAppLocked = useBiometricAuthStore.getState().isLocked;
const memoryCommand = MemoryEngine.parseCommand(sanitized);

if (isAppLocked && (memoryCommand || /^(?:what is my name|who am i|what do you know|what do you remember)/i.test(sanitized))) {
  const lockedMsg = 'The app is locked with biometric security. Please unlock the app to access private memories.';
  session.appendStreamingResponse(lockedMsg);
  this.speakIfVoice(lockedMsg, isVoiceInput, session);
  return lockedMsg;
}
```
- **Strengths**: Sensitive memory retrieval and storage commands are blocked when `isLocked: true`. Biometric authentication via Android KeyStore is required to unlock personal notes and private memories.
- **Gaps**: Only memory commands are gated. If the app is locked, other skills (such as calendar events, alarm toggles, or device status) remain accessible without biometric verification.

---

## 4. Audit Findings Register (Agent Orchestration)

| Finding ID | Severity | Category | File Reference | Summary & Root Cause | Impact |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **AUDIT-ORCH-001** | **P0 - Blocker** | Security / Safety | `src/engine/orchestrator/AIOrchestrator.ts:187-198` | Verbal confirmation accepted for Tier 3/4 pending actions via speech input. | Acoustic leakage, ambient noise, or TV speech can trigger unauthorized SMS/calls without physical touch. |
| **AUDIT-ORCH-002** | **P0 - Blocker** | Architecture | `src/engine/orchestrator/AIOrchestrator.ts:790-832` | Total absence of multi-step ReAct loop; tool observations never fed back to LLM. | Multi-step reasoning is impossible; orchestrator only outputs hardcoded single-turn template strings. |
| **AUDIT-ORCH-003** | **P1 - High** | Architecture | `src/engine/agent/VoiceAgentOrchestrator.ts` vs `AIOrchestrator.ts` | Two competing orchestrators connected to different backends. | Disjointed conversational experiences between HomeScreen and VoiceAssistantScreen. |
| **AUDIT-ORCH-004** | **P1 - High** | Concurrency / Lifecycle | Multiple files (`useChatConversation:17`, `useVoiceAssistant:14`, `AppNavigator:25`, `useLLMHealthStore:46`) | Uncoordinated `new AIOrchestrator()` instantiated at module scope. | Desynchronized state, duplicate tool registry startup validation, independent cancellation tokens. |
| **AUDIT-ORCH-005** | **P2 - Medium** | Design / Maintainability | `src/engine/orchestrator/AIOrchestrator.ts:531` | Pseudo-chaining implemented via hardcoded regex `'and remind me'`. | Brittle, non-extensible task chaining; does not generalize to any other tool or workflow. |
| **AUDIT-ORCH-006** | **P2 - Medium** | Reliability | `src/engine/orchestrator/AIOrchestrator.ts:731` | Tool execution lacks an explicit timeout wrapper via `AbortSignal`. | Stalled native tool or unresponsive platform service can hang the entire orchestration turn indefinitely. |

---

## 5. Target Architecture: Unified ReAct Orchestrator Design

To remediate findings AUDIT-ORCH-001 through AUDIT-ORCH-006, the orchestration layer must be refactored into a single authoritative singleton supporting a formal ReAct loop:

```typescript
// Proposed ReAct Loop Architecture
export class UnifiedAgentOrchestrator {
  private static instance: UnifiedAgentOrchestrator;
  private readonly MAX_REACT_STEPS = 3;

  public static getInstance(): UnifiedAgentOrchestrator {
    if (!UnifiedAgentOrchestrator.instance) {
      UnifiedAgentOrchestrator.instance = new UnifiedAgentOrchestrator();
    }
    return UnifiedAgentOrchestrator.instance;
  }

  public async processTurn(
    userInput: string,
    options: TurnOptions
  ): Promise<string> {
    // 1. Fast-Path Deterministic Check (< 10ms)
    const fastPathResult = await this.intentRouter.route(userInput);
    if (fastPathResult) return fastPathResult;

    // 2. Multi-step ReAct Reasoning Loop
    let currentStep = 0;
    const conversationHistory = this.contextManager.assemble(userInput);
    const seenActions = new Set<string>();

    while (currentStep < this.MAX_REACT_STEPS) {
      currentStep++;
      
      // Generate Thought + Action
      const prompt = this.promptBuilder.buildReActPrompt(conversationHistory);
      const output = await this.runtime.generate(prompt, { signal: options.signal });
      
      const toolCall = this.toolCallNormalizer.extract(output);
      if (!toolCall) {
        // Model reached final natural language answer
        return this.cleanResponse(output);
      }

      // Infinite loop & cycle detection
      const actionKey = `${toolCall.tool}:${JSON.stringify(toolCall.params)}`;
      if (seenActions.has(actionKey)) {
        throw new Error(`Cycle detected: Tool ${toolCall.tool} invoked identically twice.`);
      }
      seenActions.add(actionKey);

      // Enforce Physical Touch on Tier 3 & Tier 4
      if (this.isHighRisk(toolCall)) {
        if (!options.isPhysicallyConfirmedByTouch) {
          return this.stageActionInModal(toolCall);
        }
      }

      // Execute Tool with strict timeout
      const observation = await this.executeWithTimeout(toolCall, 5000);

      // FEED OBSERVATION BACK INTO CONTEXT FOR NEXT REASONING PASS
      conversationHistory.appendObservation(toolCall, observation);
    }

    return "I completed multiple steps but reached the reasoning limit. How would you like me to proceed?";
  }
}
```

---

## 6. Actionable Remediation Roadmap

1. **Fix Critical Physical-Touch Enforcement (P0)**:
   - In `AIOrchestrator.ts` (line 188), gate verbal confirmation with:
     ```typescript
     if (pendingAction && confirmationReply) {
       if (isVoiceInput && (pendingAction.securityTier >= 3)) {
         const warning = "For your security, please tap Confirm on your screen to complete this action.";
         session.appendStreamingResponse(warning);
         this.speakIfVoice(warning, isVoiceInput, session);
         return warning;
       }
       // Only allow verbal confirmation for Tier 1 or Tier 2 actions
     }
     ```
2. **Consolidate to a Single Authoritative Orchestrator (P1)**:
   - Deprecate `VoiceAgentOrchestrator.ts`.
   - Convert `AIOrchestrator` to a strict singleton (`AIOrchestrator.getInstance()`).
   - Replace all 4 module-scope `new AIOrchestrator()` calls with `AIOrchestrator.getInstance()`.
3. **Implement True ReAct Multi-Step Feedback Loop (P0 / P1)**:
   - Remove the hardcoded `if (toolCall.tool === ...)` string formatter.
   - Append the tool execution observation to the dialogue context:
     ```text
     <|im_start|>assistant
     {"tool": "get_battery", "params": {}}
     <|im_end|>
     <|im_start|>tool
     {"batteryLevel": 18, "isCharging": false}
     <|im_end|>
     <|im_start|>assistant
     ```
   - Re-invoke `runtime.generate()` to allow the model to produce a natural synthesis or subsequent action.
4. **Wrap Tool Executions in AbortSignal Timeouts (P2)**:
   - Enforce a 5000ms `AbortSignal.timeout(5000)` on all local automation tools in `ToolRegistry.execute()`.

---

## 7. Verification Method

1. **Verify Verbal Confirmation Behavior**:
   Inspect `src/engine/orchestrator/AIOrchestrator.ts` lines 185–204.
2. **Verify Tool Observation Absence**:
   Inspect `src/engine/orchestrator/AIOrchestrator.ts` lines 789–832.
3. **Verify Module-Scope Instantiations**:
   ```powershell
   Get-ChildItem -Path src -Recurse -Filter "*.ts*" | Select-String "new AIOrchestrator"
   ```
   *Expected Result*: 4 distinct files instantiating separate orchestrator objects.
4. **Verify Competing Orchestrators**:
   Inspect `src/engine/agent/VoiceAgentOrchestrator.ts` vs `src/engine/orchestrator/AIOrchestrator.ts`.
