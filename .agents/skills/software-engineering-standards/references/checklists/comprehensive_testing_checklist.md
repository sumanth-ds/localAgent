# Comprehensive Testing Review Checklist

Use this checklist during **Phase 5 (Validate)** and **Phase 6 (Review)** to verify testing rigor:

## 1. Automated Execution Verification (Never Guess)
- [ ] **Real Execution**: Has the test suite been executed with actual terminal output inspected?
- [ ] **Zero Failures**: Did all executed test suites finish with exit code 0?
- [ ] **Typecheck Passed**: Did `npm run typecheck` complete with zero errors?
- [ ] **Linter Passed**: Did `npm run lint` report zero errors and zero warnings?
- [ ] **Formatting Checked**: Did `npm run format:check` pass cleanly?

## 2. Test Category Coverage
- [ ] **Unit Tests**:
  - [ ] Pure logic, sanitizers, chunkers, and state machine transitions covered.
  - [ ] Boundary conditions (null, empty, extreme numbers) tested.
  - [ ] Error paths and unexpected inputs asserted.
- [ ] **Integration Tests**:
  - [ ] Inter-module coordination tested (`npm run test:backend`).
  - [ ] State store updates and subscription reactions verified.
  - [ ] Tool registry and parameter validation tested.
- [ ] **Reliability & Interruption Tests**:
  - [ ] User barge-in during speech recognition tested.
  - [ ] Interruption during active TTS playback tested.
  - [ ] Tool execution timeout and cancellation tested.
- [ ] **Performance Benchmarks**:
  - [ ] Time-to-First-Token (TTFT) asserted against budget.
  - [ ] Sentence chunking latency verified.
- [ ] **Security Tests**:
  - [ ] Prompt injection inputs sanitized and bounded.
  - [ ] Zero unapproved network requests confirmed.

## 3. Test Quality Standards
- [ ] **Descriptive Naming**: Are tests named after business requirements rather than generic IDs?
- [ ] **Isolated State**: Do tests run independently without sharing mutable state?
- [ ] **No Flaky Real Timers**: Are timeouts and delays simulated using fake timers?
- [ ] **No Skipped Tests**: Are all tests enabled (zero unaddressed `it.skip` or `test.todo`)?

---

**Testing Review Sign-Off**:
- **Reviewer**: AI Coding Agent / QA Lead
- **Status**: [ ] Approved  [ ] Changes Required
- **Executed Commands & Results Summary**:
