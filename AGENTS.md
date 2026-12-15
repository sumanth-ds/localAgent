# Repository Rules & Software Engineering Standards

## 1. Mandatory Operational Standard

All AI coding agents working in this repository MUST strictly follow the comprehensive **Software Engineering Standards Skill** located at:
`[.agents/skills/software-engineering-standards/SKILL.md](.agents/skills/software-engineering-standards/SKILL.md)`

Before beginning any task, read the main skill file and the appropriate modular reference manuals in `.agents/skills/software-engineering-standards/references/`.

---

## 2. Core Non-Negotiable Rules

1. **Local-First & Zero Involuntary Egress**:
   - 100% of features must operate in Airplane Mode without external network dependencies.
   - Zero bytes of audio, prompt text, or telemetry may leave the device without explicit BYOK configuration.
2. **Clean Architecture & Layer Isolation**:
   - Adhere strictly to layer boundaries: Presentation → Application → Orchestration → Domain → AI Runtime → Data → Native Platform.
   - Do not leak native Android/JNI code into React Native UI, and do not place business logic in view components.
3. **Mandatory 7-Phase Workflow**:
   - Every task must follow: **Understand → Analyze → Plan → Implement → Validate → Review → Report**.
   - Do not write code based on assumptions; inspect existing implementations first.
4. **Performance & Latency Budgets**:
   - Time-to-First-Token (TTFT) <= 800ms.
   - Time-to-First-Audio (TTFA) <= 1200ms using streaming sentence chunking (`SentenceChunker.ts`).
   - Maximum resident RAM ceiling <= 1.6GB.
5. **Security & Human-in-the-Loop**:
   - Tier 3 (SMS, calls) and Tier 4 (destructive mutations) tools require explicit physical touch confirmation on `AgentActionCard`.
   - Sanitize all prompt inputs against prompt injection and control token attacks using `PromptSanitizer.ts`.
6. **Strict Design System Consistency**:
   - Never write hardcoded hex color codes or arbitrary spacing values.
   - Use tokens exclusively from `src/shared/theme/` and reuse components from `src/shared/ui/`.
7. **Automated Verification Law**:
   - Never claim a test passed unless you have actually executed it and verified its exit code 0.
   - Required quality commands before finishing: `npm run typecheck`, `npm run lint`, `npm test`.
8. **Understand Plain-Language Requests**:
   - Infer the intended outcome from the user's words and the repository; do not require nontechnical users to specify implementation details.
   - Proceed when one safe, conventional interpretation exists. Ask in plain language only when ambiguity materially affects behavior, scope, privacy, security, cost, data integrity, or irreversible actions.
   - Implement and verify the smallest complete solution, then explain it clearly without unnecessary jargon.

---

## 3. Quick Reference Map

- **Skill Entry Point**: `.agents/skills/software-engineering-standards/SKILL.md`
- **Architecture Manual**: `.agents/skills/software-engineering-standards/references/01_architecture_and_system_design.md`
- **Local-First AI Manual**: `.agents/skills/software-engineering-standards/references/02_local_first_ai_engineering.md`
- **Agent Orchestration Manual**: `.agents/skills/software-engineering-standards/references/03_agent_orchestration_standards.md`
- **Latency & Performance Manual**: `.agents/skills/software-engineering-standards/references/04_latency_and_performance_engineering.md`
- **Security & Privacy Manual**: `.agents/skills/software-engineering-standards/references/05_security_and_privacy_engineering.md`
- **Code Quality Manual**: `.agents/skills/software-engineering-standards/references/06_code_quality_and_standards.md`
- **UI/UX & Design Tokens Manual**: `.agents/skills/software-engineering-standards/references/07_ui_ux_and_design_system.md`
- **Testing & QA Manual**: `.agents/skills/software-engineering-standards/references/08_testing_and_quality_assurance.md`
- **Android Platform Manual**: `.agents/skills/software-engineering-standards/references/09_android_and_native_engineering.md`
- **Observability Manual**: `.agents/skills/software-engineering-standards/references/10_observability_and_diagnostics.md`
- **Git & Documentation Manual**: `.agents/skills/software-engineering-standards/references/11_git_and_documentation_standards.md`
- **Concurrency Manual**: `.agents/skills/software-engineering-standards/references/12_concurrency_and_resource_management.md`
- **Dependency Management Manual**: `.agents/skills/software-engineering-standards/references/13_dependency_management.md`
- **Accessibility & i18n Manual**: `.agents/skills/software-engineering-standards/references/14_accessibility_and_i18n.md`
- **Checklists**: `.agents/skills/software-engineering-standards/references/checklists/`
- **Task Report Template**: `.agents/skills/software-engineering-standards/references/templates/task_completion_report_template.md`
