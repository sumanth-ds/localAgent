# Architecture Review Checklist

Use this checklist during **Phase 3 (Plan)** and **Phase 6 (Review)** to verify architectural integrity:

## 1. Architectural Boundaries & Clean Architecture
- [ ] **Layer Isolation**: Does the code adhere to layer boundaries (Presentation → Application → Orchestration → Domain → Runtime → Data → Native Platform)?
- [ ] **Zero Native Leakage**: Are Android OS classes, JNI pointers, or native C++ structures hidden behind Expo Modules or clean TypeScript interfaces?
- [ ] **Dependency Inversion**: Are high-level modules decoupled from low-level implementations using interfaces (`IModelRuntime`, `ITool`, `IAudioOutputSink`)?
- [ ] **Dependency Injection**: Are dependencies injected via factories or constructor parameters rather than hardcoded global singletons?
- [ ] **No Circular Dependencies**: Has `npx madge --circular src/` been verified with 0 cycles detected?

## 2. SOLID Principles Adherence
- [ ] **Single Responsibility**: Does each modified class or module have only one reason to change?
- [ ] **Open/Closed**: Can new capabilities (e.g., tools, models) be added without modifying existing orchestrator code?
- [ ] **Liskov Substitution**: Can mock implementations (`MockSimulationRuntime`) substitute for native engines without throwing unexpected errors?
- [ ] **Interface Segregation**: Are interfaces fine-grained and focused, rather than bloated God interfaces?

## 3. State Management & Data Flow
- [ ] **Unidirectional Flow**: Does state mutate strictly via actions/methods in Zustand stores?
- [ ] **Immutability**: Are state updates completely immutable (no in-place mutations of arrays or nested objects)?
- [ ] **Granular Subscriptions**: Do React components subscribe only to relevant slices of store state (e.g., `useVoiceStore(s => s.sessionStatus)`)?

## 4. Modularity & Reusability
- [ ] **No Code Duplication**: Is shared logic reused from established domain utilities?
- [ ] **No Premature Abstraction**: Are abstractions justified by at least three distinct call sites?
- [ ] **Error Boundaries**: Are errors captured at appropriate layer boundaries with typed result objects?

---

**Architecture Review Sign-Off**:
- **Reviewer**: AI Coding Agent / Senior Engineer
- **Status**: [ ] Approved  [ ] Changes Required
- **Architectural Impact Notes**:
