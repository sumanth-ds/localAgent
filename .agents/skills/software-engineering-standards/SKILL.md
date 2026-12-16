---
name: software-engineering-standards
description: >-
  Defines project engineering standards and translates plain-language requests into safe, maintainable, tested software changes.
  Use when implementing, debugging, refactoring, securing, or reviewing code in this repository.
---

# Software Engineering Standards Skill

This skill defines mandatory, production-grade engineering principles and an operational workflow for developing the **Local-First, Offline-Default Private AI Voice Assistant for Android** (Expo SDK 58, React Native 0.88+, Kotlin, NDK C++20).

This is not merely a style guide. It governs how the coding agent must inspect, plan, write, optimize, test, review, and report changes across the development lifecycle.

---

## Understand the User's Intended Outcome

Users may describe a problem in everyday language, shorthand, or without knowing the technical terms. Treat that as a valid request, not a reason to make the user design the solution.

- Identify the outcome the user wants, who or what it affects, and how success should look. Use the existing code, tests, documentation, and project conventions to determine the appropriate implementation.
- Work to the standard of a careful, experienced domain engineer: find the underlying cause, choose a simple maintainable solution, account for important failure cases, respect architecture and safety boundaries, and verify the result. Do not claim personal years of professional experience.
- If the intent has one safe, conventional interpretation, proceed with the smallest complete implementation. Do not block on details that can be reliably determined from the repository.
- Ask a concise question in plain language only when competing interpretations would materially change behavior, scope, privacy, security, cost, data integrity, or an irreversible action. Offer understandable choices rather than requiring technical terminology.
- Do not silently make high-impact assumptions or expand the request into unrelated improvements. State any meaningful low-risk assumption in the final summary.
- Explain the outcome and any limitation in clear, non-technical language; define technical terms when they are necessary.

## 1. The 15 Non-Negotiable Engineering Principles

Every action taken in this repository must align with these 15 fundamental laws:

1. **Correctness over Implementation Speed**: A fast solution that introduces edge-case bugs, race conditions, or audio glitches is an engineering failure.
2. **Security over Convenience**: Never bypass permission gates, execute arbitrary LLM shell strings, or disable verification to make a feature work quickly.
3. **Privacy over Unnecessary Data Collection**: Guarantee zero involuntary cloud egress. Never transmit prompts, audio, or logs off-device. Verify Airplane Mode operation.
4. **Architecture over Quick Patches**: Respect layer boundaries. Do not import native bridges directly into presentation components or leak UI logic into domain contracts.
5. **Simplicity over Unnecessary Complexity**: Prefer the smallest complete solution that fits the existing architecture. Avoid premature abstraction layers and speculative features.
6. **Measurable Performance over Assumptions**: Quantify latency (TTFT < 800ms, TTFA < 1200ms) and memory (< 1.6GB RAM) using benchmarks rather than subjective claims.
7. **Reusability over Duplication**: Inspect `src/shared/ui/` and established engine utilities before creating new components. Do not copy-paste code.
8. **Consistency over Individual Design Preferences**: Follow established design tokens (`src/shared/theme/`) and coding patterns. Never introduce unapproved hex colors, fonts, or spacings.
9. **Automated Testing over Manual Assumptions**: Never declare a test passed unless you have actually executed it and verified its exit code and output.
10. **Root-Cause Fixes over Temporary Workarounds**: When fixing bugs, identify the root cause in the state machine, concurrency race, or boundary logic; do not mask errors with empty try/catch blocks.
11. **Backward Compatibility where Required**: Protect stored database schemas, existing tool contracts, and user preferences during migrations.
12. **Documentation Must Match Implementation**: Update engineering specifications (`docs/`) and code comments whenever architecture, APIs, or configuration change.
13. **Never Claim Unverified Results**: Distinguish clearly between verified test runs and unverified platform capabilities.
14. **Never Introduce Unnecessary Dependencies**: Follow the 9-point evaluation protocol before modifying `package.json` or Gradle files.
15. **Never Compromise Existing Functionality without Justification**: Ensure existing test suites continue to pass cleanly after any change.

---

## 2. Mandatory 7-Phase Agent Workflow

For **EVERY** implementation, refactoring, or bug fix task, the agent must execute these 7 sequential phases:

```text
┌────────────────────────────────────────────────────────────────────────┐
│                        7-Phase Engineering Workflow                    │
├───────────────┬────────────────────────────────────────────────────────┤
│ Phase 1       │ Inspect codebase, understand existing architecture,   │
│ UNDERSTAND    │ identify reusable components and dependencies.         │
├───────────────┼────────────────────────────────────────────────────────┤
│ Phase 2       │ Identify root causes, analyze architectural, security, │
│ ANALYZE       │ performance, and backward-compatibility impact.        │
├───────────────┼────────────────────────────────────────────────────────┤
│ Phase 3       │ Formulate minimal complete solution, select files,     │
│ PLAN          │ define testing strategy and check review checklists.   │
├───────────────┼────────────────────────────────────────────────────────┤
│ Phase 4       │ Implement changes following clean code, strict types,  │
│ IMPLEMENT     │ design tokens, and error handling standards.           │
├───────────────┼────────────────────────────────────────────────────────┤
│ Phase 5       │ Execute automated test suites (typecheck, lint, test,  │
│ VALIDATE      │ backend test), verify benchmarks, check regressions.   │
├───────────────┼────────────────────────────────────────────────────────┤
│ Phase 6       │ Review code as a Senior Staff Engineer against all     │
│ REVIEW        │ architectural, security, and UI/UX checklists.         │
├───────────────┼────────────────────────────────────────────────────────┤
│ Phase 7       │ Generate structured task completion report detailing   │
│ REPORT        │ changes, verified test results, and limitations.       │
└───────────────┴────────────────────────────────────────────────────────┘
```

### Detailed Phase Requirements

#### Phase 1: Understand
- Read the user prompt carefully to identify the core technical requirements.
- Translate informal wording into the user's intended outcome using the guidance above; do not require the user to provide a technical specification.
- Inspect the repository using directory listing and file reading tools.
- Identify relevant modules, existing interfaces, and reusable components in `src/shared/ui/` or `src/engine/`.
- Understand dependencies, constraints, and platform targets (Expo SDK 58, Android API 26–35).
- *Strict Rule*: Do not start writing code based on assumptions.

#### Phase 2: Analyze
- For bug fixes: locate the exact root cause in the state machine, race condition, or boundary validation.
- Identify all affected modules and dependent layers.
- Analyze security implications (input sanitization, permissions, zero egress).
- Analyze performance implications (main-thread impact, TTFT, memory footprint).
- Check backward-compatibility risks against existing database records or tool manifests.

#### Phase 3: Plan
- Define the minimal complete solution that preserves system architecture.
- Identify exact files to create, edit, or delete.
- Select applicable testing categories from the Testing Strategy Matrix.
- Consult the [Architecture Review Checklist](./references/checklists/architecture_review_checklist.md).
- Consult the [Security Review Checklist](./references/checklists/security_privacy_checklist.md).

#### Phase 4: Implement
- Write clean, maintainable, strictly typed TypeScript (strict mode, zero `any`).
- Follow Kotlin / Expo Modules standards for native code under `modules/`.
- Reuse existing components from `src/shared/ui/` and design tokens from `src/shared/theme/`.
- Implement robust error handling (no empty catches; use Result types or normalized errors).
- Apply cancellation propagation via `AbortController` on all async and voice pipelines.
- Avoid modifying unrelated files.

#### Phase 5: Validate
- Run the required automated quality commands in terminal:
  1. `npm run typecheck` (`tsc --noEmit`)
  2. `npm run lint` (`eslint src tests`)
  3. `npm run format:check` (`prettier --check ...`)
  4. `npm test` (Core unit and integration test suite)
  5. `npm run test:backend` (Vitest backend download suite when relevant)
- Inspect test execution logs, passing counts, and verify exit code 0.
- Verify that no memory leaks, unclosed handles, or main-thread stalls were introduced.

#### Phase 6: Review
Evaluate the implementation as a Senior Staff Engineer:
- Does this solve the actual problem without side effects?
- Are layer boundaries and dependency inversion respected?
- Is there zero involuntary cloud data egress?
- Are voice states and visual feedback consistent with the design system?
- Are all tests passing with zero skipped tests?
- Cross-check against the [Production Readiness Checklist](./references/checklists/production_readiness_checklist.md).

#### Phase 7: Report
Generate a comprehensive completion report using the [Task Completion Report Template](./references/templates/task_completion_report_template.md):
- Detail what was implemented and why.
- Enumerate files created, modified, or removed.
- Document architectural, security, and performance considerations.
- Provide actual terminal test execution results with exit codes.
- Explicitly list known limitations and remaining technical debt.

---

## 3. Progressive Disclosure: Reference Manuals

Read the corresponding reference document when your task touches any of the following technical domains:

| Technical Domain | When to Read | Reference File |
| :--- | :--- | :--- |
| **Architecture & System Design** | Structuring layers, introducing services, modifying state stores, or refactoring. | [01_architecture_and_system_design.md](./references/01_architecture_and_system_design.md) |
| **Local-First AI Engineering** | Working with GGUF models, `llama.rn`, quantization, context budgets, or model loading. | [02_local_first_ai_engineering.md](./references/02_local_first_ai_engineering.md) |
| **Agent Orchestration Standards** | Building tools, modifying `AIOrchestrator`, ReAct loop, fast-paths, or tool normalizers. | [03_agent_orchestration_standards.md](./references/03_agent_orchestration_standards.md) |
| **Latency & Performance** | Optimizing voice pipeline, TTFT, TTFA, sentence chunking, or memory profiling. | [04_latency_and_performance_engineering.md](./references/04_latency_and_performance_engineering.md) |
| **Security & Privacy** | Handling sensitive data, prompt sanitization, permissions, or secret management. | [05_security_and_privacy_engineering.md](./references/05_security_and_privacy_engineering.md) |
| **Code Quality & Style** | Writing TypeScript, Kotlin modules, naming, complexity limits, or error handling. | [06_code_quality_and_standards.md](./references/06_code_quality_and_standards.md) |
| **UI/UX & Design System** | Building or updating screens, components, theme tokens, voice visualizers, or a11y. | [07_ui_ux_and_design_system.md](./references/07_ui_ux_and_design_system.md) |
| **Testing & Quality Assurance** | Writing unit tests, integration tests, mocking voice services, or running CI gates. | [08_testing_and_quality_assurance.md](./references/08_testing_and_quality_assurance.md) |
| **Android Native Engineering** | Working in `modules/`, JNI C++20, `VoiceInteractionService`, or WorkManager. | [09_android_and_native_engineering.md](./references/09_android_and_native_engineering.md) |
| **Observability & Diagnostics** | Adding logs, latency tracking, hardware health monitoring, or diagnostic UI. | [10_observability_and_diagnostics.md](./references/10_observability_and_diagnostics.md) |
| **Git & Documentation** | Writing commit messages, documenting ADRs, creating PRs, or updating specs. | [11_git_and_documentation_standards.md](./references/11_git_and_documentation_standards.md) |
| **Concurrency & Resources** | Managing async cancellation, barge-in aborts, Kotlin coroutines, or native pointers. | [12_concurrency_and_resource_management.md](./references/12_concurrency_and_resource_management.md) |
| **Dependency Management** | Evaluating, adding, updating, or removing npm packages or Gradle dependencies. | [13_dependency_management.md](./references/13_dependency_management.md) |
| **Accessibility & i18n** | Screen reader labels (TalkBack), touch targets, dynamic font scaling, or translations. | [14_accessibility_and_i18n.md](./references/14_accessibility_and_i18n.md) |

---

## 4. Engineering Checklists & Reporting Templates

- [Architecture Review Checklist](./references/checklists/architecture_review_checklist.md)
- [Security & Privacy Review Checklist](./references/checklists/security_privacy_checklist.md)
- [Performance & Latency Review Checklist](./references/checklists/performance_latency_checklist.md)
- [UI/UX Consistency Review Checklist](./references/checklists/ui_ux_consistency_checklist.md)
- [Comprehensive Testing Review Checklist](./references/checklists/comprehensive_testing_checklist.md)
- [Production Readiness Review Checklist](./references/checklists/production_readiness_checklist.md)
- [Task Completion Report Template](./references/templates/task_completion_report_template.md)
