# Testing and Quality Assurance Standards

## 1. Absolute Non-Negotiable: The Verification Rule

**Rule**: Never claim that a test passed unless it was actually executed and its output verified.
- Guessing or assuming test outcomes is strictly forbidden.
- When submitting changes or reporting completion, include the exact command executed, exit code, and test summary.
- If a specific test category cannot be run in the current environment (e.g., physical Android hardware tests in a headless CI/CLI environment), explicitly state that limitation and document manual verification steps.

---

## 2. Test Execution Commands in this Codebase

| Command | Purpose & Scope | Runner |
| :--- | :--- | :--- |
| `npm test` | Core unit & integration suite (voice state machine, memory, security, orchestration, wake word, tools, download engine, settings). | Node.js Test Runner with `tsx` & setup mocks |
| `npm run test:backend` | Tests for `BackendDownloadManager` and background model file validation. | Vitest (`vitest.config.ts`) |
| `npm run test:integration`| Verbose backend download and model integrity integration test. | Vitest with verbose reporter |
| `npm run test:all` | Comprehensive quality gate: Lint + Prettier Check + Typecheck + Unit Tests. | Composite NPM script |
| `npm run typecheck` | TypeScript compiler validation (`tsc --noEmit`). | TypeScript Compiler |
| `npm run lint` | ESLint static code analysis across `src/` and `tests/`. | ESLint 9/10 |

---

## 3. Comprehensive Testing Categories & Scope

Select appropriate test categories based on what was modified:

```text
┌────────────────────────────────────────────────────────────────────────┐
│                        Testing Strategy Matrix                         │
├─────────────────┬──────────────────────────────────────────────────────┤
│ 1. Unit         │ Business logic, sanitizers, chunkers, state machines,│
│                 │ Zod schemas, utility math, fast-path routers         │
├─────────────────┼──────────────────────────────────────────────────────┤
│ 2. Integration  │ Tool registry + execution, DownloadManager + cache,   │
│                 │ Storage + SQLCipher, State stores + engine bridges   │
├─────────────────┼──────────────────────────────────────────────────────┤
│ 3. UI           │ Component renders, theme tokens, touch targets,      │
│                 │ empty/error/loading states, accessibility labels     │
├─────────────────┼──────────────────────────────────────────────────────┤
│ 4. End-to-End   │ Voice: Wake → Listen → STT → Plan → Tool → TTS       │
│                 │ Model: Download → Checksum → Load → Stream → Unload  │
├─────────────────┼──────────────────────────────────────────────────────┤
│ 5. Performance  │ Time-To-First-Token (TTFT), TTFA, audio pipeline lag,│
│                 │ RAM consumption (< 1.6GB), CPU core pinning          │
├─────────────────┼──────────────────────────────────────────────────────┤
│ 6. Security     │ Prompt injection defense, secret scanning (gitleaks),│
│                 │ zero-egress verification, exported Android components│
├─────────────────┼──────────────────────────────────────────────────────┤
│ 7. Reliability  │ Barge-in interruption, tool timeouts, retry limits,  │
│                 │ corrupt model recovery, thermal throttling transitions│
├─────────────────┼──────────────────────────────────────────────────────┤
│ 8. Compatibility│ Expo Go Simulation Mode vs Expo Dev Build,           │
│                 │ Android 8.0 (API 26) through Android 15 (API 35)     │
├─────────────────┼──────────────────────────────────────────────────────┤
│ 9. Contract     │ Tool schema adherence (`skillContract.test.ts`),      │
│                 │ Reliability regression matrix                        │
└─────────────────┴──────────────────────────────────────────────────────┘
```

---

## 4. Category-Specific Guidelines

### 1. Unit Testing
- Test pure functions, state transitions, and boundary values.
- Mocks must strictly adhere to domain interfaces (see `tests/mocks/node-test-setup.cjs`).
- Test edge cases: empty strings, malformed JSON, strings containing control tokens (`<|im_start|>`), zero audio buffers.

### 2. Integration Testing
- Verify coordination between modules:
  - `AIOrchestrator` calling `ToolRegistry`.
  - `ModelDownloader` invoking `ModelFileValidator`.
  - `VoiceSessionController` interacting with `InterruptionController`.
- Verify database migrations and schema evolution in storage modules.

### 3. Reliability & Interruption (Barge-In) Testing
- Every voice feature must be tested for sudden cancellation:
  - What happens if the user interrupts during STT transcription?
  - What happens if the user interrupts halfway through a 3-sentence TTS speech playback?
  - Does the audio output stop immediately? Is the LLM token stream cancelled?

### 4. Performance & Latency Regression Benchmarks
- Benchmark critical paths before and after changes:
  - Measure TTFT using `performance.now()`.
  - Measure token throughput (`tokens / second`).
  - Verify that no synchronous heavy computation was introduced on the React Native JS thread.

### 5. Security & Privacy Testing
- Test prompt injection resistance: provide prompts with system directive overrides and ensure they are sanitized.
- Test zero-egress: execute tools in Airplane Mode or verify network mocks record zero unapproved HTTP requests.

---

## 5. Writing Maintainable Tests: Best Practices

1. **Descriptive Test Names**: Name tests after the requirement being validated, not the implementation:
   - ❌ `test('test 1', () => ...)`
   - ✅ `test('AIOrchestrator halts execution when tool calls exceed maxSteps limit', async () => ...)`
2. **Arrange-Act-Assert (AAA)**: Clearly separate setup, execution, and verification phases.
3. **Avoid Test Interdependence**: Every test must set up and tear down its own state; never rely on state mutations from previous tests.
4. **Deterministic Time**: When testing timeouts or retry backoffs, use fake timers (`vi.useFakeTimers()` or timer mock utilities) rather than real sleep delays.

---

## 6. Anti-Patterns & Mistakes to Avoid

| Anti-Pattern | Why it is Forbidden | Required Practice |
| :--- | :--- | :--- |
| **Claiming tests passed without running** | Hallucinates confidence; hides broken builds. | Run the test command and print actual terminal output. |
| **Flaky Sleep Timers (`await sleep(1000)`)**| Causes intermittent CI failures on slow hardware. | Await explicit state condition or use fake timers. |
| **Asserting on implementation details** | Brittle tests break during harmless refactoring. | Assert on public interface contracts and observable outputs. |
| **Skipping failing tests (`it.skip`)** | Silently introduces tech debt and regressions. | Fix the root cause or delete obsolete tests with justification. |

---

## 7. Verification Checklist

- [ ] Does `npm run test:all` pass cleanly with exit code 0?
- [ ] Were unit tests added or updated for all modified business logic?
- [ ] Are barge-in and cancellation paths tested for voice modifications?
- [ ] Are edge cases (null inputs, boundary values, network failures) explicitly asserted?
- [ ] Did you include the actual test execution output in your report?
