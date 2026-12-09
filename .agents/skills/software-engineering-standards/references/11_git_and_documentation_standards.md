# Git and Documentation Standards

## 1. Git Workflow & Commit Standards

This repository enforces strict change control to ensure traceable, bisectable, and high-quality git history.

### A. Conventional Commits Standard
All commit messages must adhere to the Conventional Commits specification:

```text
<type>(<optional scope>): <short description in imperative present tense>

[optional body explaining WHY the change was made, technical context, and impact]

[optional footer with breaking changes or issue references]
```

#### Allowed Types:
- `feat`: A new user-facing feature or capability.
- `fix`: A bug fix or patch.
- `refactor`: Code reorganization with zero changes to behavior or API.
- `perf`: A performance optimization or latency reduction.
- `test`: Adding or fixing automated tests without modifying production code.
- `docs`: Documentation updates only.
- `chore`: Maintenance tasks, dependency updates, or build configuration changes.

#### Common Scopes:
`voice`, `orchestrator`, `runtime`, `llama`, `sherpa`, `tools`, `ui`, `memory`, `storage`, `android`

#### Example:
```text
feat(voice): implement pipelined sentence chunking for TTS streaming

Stream LLM tokens into sentence buffers and enqueue speech synthesis
on first punctuation boundary, reducing TTFA from 2400ms to 950ms.

Closes #142
```

---

## 2. Commit Hygiene & Safety Rules

1. **Atomic Commits**: Each commit must represent a single logical unit of change that compiles and passes tests independently. Never combine unrelated bug fixes and UI refactors into a single commit.
2. **Never Overwrite Unrelated Changes**: Inspect git diffs (`git status`, `git diff`) before committing to ensure no unintended files or developer scratch edits are included.
3. **No Destructive Operations**: Never execute `git push --force`, `git reset --hard`, or `git clean -fd` without explicit authorization.
4. **Secret Scanning Check**: Before committing, ensure `.gitleaks.toml` rules are respected. Never commit API keys, Keystore passwords, or `.env` files.

---

## 3. Branch Naming Conventions

Branch names must follow a standard prefix hierarchy:
- `feature/<ticket-or-name>`: New features (e.g., `feature/voice-barge-in-detection`).
- `fix/<issue-name>`: Bug fixes (e.g., `fix/sherpa-audio-buffer-overflow`).
- `refactor/<target>`: Structural refactoring (e.g., `refactor/modular-voice-engine`).
- `perf/<metric>`: Latency or memory improvements (e.g., `perf/reduce-cold-startup-time`).

---

## 4. Documentation Standards & Maintenance

Whenever architecture, APIs, tools, or configuration parameters change, documentation must be updated in the same change set:

### Standard Document Control Header
All engineering specifications under `docs/` must maintain this header:

```markdown
# [Specification Title]

**Master Document ID:** DOC-[CATEGORY]-[NUMBER]  
**Version:** 1.x.x  
**Baseline Date:** YYYY-MM-DD  
**Status:** Approved / In Review  
**App Framework:** Expo SDK 58 | React Native 0.88+  
**Target Platform:** Android Native (API 26+)  
```

### Architecture Decision Records (ADRs)
When making significant architectural choices (e.g., choosing `llama.rn` over custom JNI, or opting for `sherpa-onnx` over Google STT), write an ADR in `docs/02_core_architecture/adrs/` containing:
1. **Title & Date**: Context of decision.
2. **Status**: Proposed / Accepted / Deprecated / Superseded.
3. **Context & Problem Statement**: Why a decision was required.
4. **Decision Drivers**: Latency, offline requirement, memory constraint, licensing.
5. **Considered Options**: Alternative architectures evaluated.
6. **Decision Outcome**: Selected option with technical justification.
7. **Consequences**: Positive, negative, and neutral trade-offs.

---

## 5. Anti-Patterns & Mistakes to Avoid

| Anti-Pattern | Why it is Harmful | Required Alternative |
| :--- | :--- | :--- |
| **Vague commit messages ("fixed bugs", "update")** | Makes `git log` and `git bisect` impossible to trace. | Use Conventional Commits with clear imperative summary. |
| **Mega-commits (50 files modified at once)** | Impossible to review effectively; high regression risk. | Break into small, atomic, reviewable commits. |
| **Outdated documentation** | Future developers and agents follow obsolete patterns. | Update docs in the same PR where architecture changes. |
| **Committing scratch files / build artifacts** | Bloats repository size and pollutes VCS. | Ensure `.gitignore` covers scratch directories, `.cxx`, and `.expo`. |

---

## 6. Verification Checklist

- [ ] Does the commit message strictly follow Conventional Commits format?
- [ ] Are all commits atomic and self-contained?
- [ ] Has documentation been updated to reflect architectural or API changes?
- [ ] Does `git status` show only intended files staged for commit?
