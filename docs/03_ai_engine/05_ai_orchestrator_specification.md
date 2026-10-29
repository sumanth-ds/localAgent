# AI Orchestrator Specification

**Document ID:** DOC-AI-005  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** AI Orchestration & Systems Group  
**Classification:** Core Logic Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Orchestration Group | Orchestrator state machine, intent parsing, ReAct loop execution, and error boundaries. |

---

## 1. Intent Parsing & Routing Architecture

```mermaid
flowchart TD
    Input[Transcribed User Input] --> PreFilter{Fast Regex Rule Match?}
    PreFilter -- Yes (e.g. 'Stop', 'Flashlight on') --> DirectTool[Direct Native Execution]
    PreFilter -- No --> BuildPrompt[Assemble Context & Memory]
    BuildPrompt --> LLM[Local LLM Stream via expo-local-ai]
    LLM --> JSONCheck{Is JSON Tool Call?}
    JSONCheck -- Yes --> Validate[Validate Schema with Zod]
    Validate -- Valid --> Sandbox[Execute Tool in Expo Module Sandbox]
    Validate -- Invalid --> Correction[Re-prompt with Error]
    Sandbox --> ToolResult[Obtain Execution Result]
    ToolResult --> FollowUpLLM[LLM Synthesizes Natural Voice Answer]
    JSONCheck -- No --> StreamTTS[Stream Markdown to UI & TTS]
```
