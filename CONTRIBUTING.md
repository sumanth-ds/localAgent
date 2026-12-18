# Contributing to Local-First Private AI Voice Assistant

Thank you for your interest in contributing! This project is an offline-default, privacy-first Android AI voice assistant built with Expo, React Native, TypeScript, Kotlin, and on-device AI runtimes (`llama.cpp`, `Sherpa-ONNX`, and ONNX Runtime).

## Core Principles

All contributions must uphold the repository's non-negotiable standards (see [AGENTS.md](./AGENTS.md)):

1. **100% Local-First & Zero Involuntary Egress**: Features must work offline in Airplane Mode. Never transmit prompts, audio, or telemetry off-device without explicit user configuration.
2. **Clean Architecture**: Respect layer boundaries (`Presentation -> Application -> Orchestration -> Domain -> AI Runtime -> Data -> Native Platform`). Keep native Android/JNI code out of React Native UI components, and keep business logic out of view components.
3. **Security & Human-in-the-Loop**: Tier 3 (calls, SMS) and Tier 4 (destructive actions) tools must require explicit physical touch confirmation on `AgentActionCard`. Sanitize prompt inputs via `PromptSanitizer.ts`.
4. **Design System Consistency**: Use theme tokens from `src/shared/theme/` and shared components from `src/shared/ui/`. Avoid hardcoded hex colors or arbitrary spacing.

---

## Development Setup

### Prerequisites

- **Node.js**: `>= 20.0.0` (Node 22 recommended)
- **Java**: JDK 17
- **Android SDK**: API 35 (Android 15)
- **Android NDK**: r26b (`26.1.10909125`) or `27.1.12297006`
- **CMake**: `3.22.1`

### Install Dependencies

```bash
git clone https://github.com/sumanth-ds/localAgent.git
cd localAgent
npm ci
```

For full native Android and NDK setup instructions, see [docs/10_quality_and_operations/developer_setup_guide.md](./docs/10_quality_and_operations/developer_setup_guide.md).

---

## Pull Request Workflow

1. **Fork & Branch**: Create a descriptive branch from `main` (e.g., `feat/my-feature` or `fix/my-bugfix`).
2. **Keep History Linear**: `main` enforces linear history (no merge commits). Rebase your branch onto `main` before opening or updating a PR.
3. **Write Focused Changes**: Keep PRs scoped to a single feature or fix, and update tests and documentation when behavior changes.
4. **Run All Verification Checks**: All checks below must pass locally before submitting a PR:

```bash
npm run format:check
npm run lint
npm run typecheck
npm test
npm run test:backend
```

5. **Open a Pull Request**: Target `main`, describe what changed and why, and note which tests were run.

---

## Reporting Bugs & Security Issues

- **Bugs & Feature Requests**: Open an issue with reproduction steps, device/Android version, and relevant logs.
- **Security Vulnerabilities**: Please follow the responsible disclosure process in [SECURITY.md](./SECURITY.md) instead of opening a public issue.

---

## License

By contributing to this repository, you agree that your contributions will be licensed under the **Apache License, Version 2.0**. See [LICENSE](./LICENSE) for the full license text.
