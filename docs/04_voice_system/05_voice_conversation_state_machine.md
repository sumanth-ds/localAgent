# Voice Conversation State Machine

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
