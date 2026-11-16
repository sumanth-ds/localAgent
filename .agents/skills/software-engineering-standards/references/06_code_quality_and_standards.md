# Professional Code Quality and Style Standards

## 1. Type Safety & TypeScript Strictness

The codebase uses **TypeScript 5+ with strict mode enabled** (`"strict": true` in `tsconfig.json`). Type safety is not optional:

### Strict Typing Guidelines
1. **No `any`**:
   - The use of the `any` type is strictly prohibited in application and engine code.
   - When a type is truly unknown (e.g., raw JSON parsing or external API responses), use `unknown` and narrow the type using Zod schemas or TypeScript type guards (`is` operator).
2. **Explicit Return Types**:
   - All exported functions, service methods, and hook return values must specify explicit return types.
3. **Strict Null and Undefined Checks**:
   - Avoid non-null assertion operators (`!`) unless immediately preceded by a proven invariant check.
   - Use optional chaining (`?.`) and nullish coalescing (`??`) rather than loose falsy checks (`||`).
4. **Discriminated Unions for State**:
   - Represent multi-state processes using discriminated unions to ensure exhaustive `switch` checking:
     ```typescript
     type SessionState =
       | { status: 'idle' }
       | { status: 'listening'; audioLevel: number }
       | { status: 'thinking'; startedAt: number }
       | { status: 'speaking'; currentSentence: string }
       | { status: 'error'; error: ErrorRecord };
     ```

---

## 2. Kotlin & Android Native Code Conventions

For native code under `modules/` and `android/`:
1. **Modern Kotlin Standards**:
   - Use Kotlin 1.9+ idioms: data classes, sealed interfaces, extension functions.
   - Favor immutability (`val` over `var`).
2. **Null Safety**:
   - Interfacing with Android Java APIs requires explicit nullability handling (`String?` vs `String`). Always check for null before dereferencing Android system services.
3. **Expo Modules API**:
   - Implement native functionality using `expo-modules-core` syntax (`AsyncFunction`, `Events`, `Property`). Do not use legacy React Native bridge (`@ReactMethod`) unless required by a third-party dependency.

---

## 3. Function & File Complexity Limits

To maintain code readability and prevent maintenance bottlenecks:

| Metric | Target | Maximum Allowed | Action if Exceeded |
| :--- | :--- | :--- | :--- |
| **Function Length** | <= 30 lines | 60 lines | Extract helper methods or pure sub-functions. |
| **File Length** | <= 250 lines | 500 lines | Split into cohesive sub-modules or modular folders. |
| **Cyclomatic Complexity** | <= 6 per function | 10 per function | Replace nested conditionals with polymorphism, table lookup, or early returns. |
| **Function Parameters** | <= 3 arguments | 4 arguments | Group parameters into a strongly-typed options object. |

---

## 4. Error Handling & Exception Management

### The "No Silent Failures" Law
Silently swallowing errors or empty catch blocks is strictly prohibited:

```typescript
// ❌ PROHIBITED: Silent error swallowing
try {
  await loadModel();
} catch (e) {}

// ✅ MANDATORY: Structured handling with typed logging & user recovery
try {
  await loadModel();
} catch (error) {
  const normalizedError = normalizeError(error);
  logger.error('Failed to load local model weights', { error: normalizedError });
  useVoiceStore.getState().setError(normalizedError);
  throw normalizedError; // or return Result.fail(normalizedError)
}
```

### Result Pattern for Operations
For operations that can fail predictably (I/O, model loading, audio initialization, tool execution), prefer returning a `Result<T, E>` type rather than throwing raw exceptions:

```typescript
type Result<T, E = Error> =
  | { success: true; data: T }
  | { success: false; error: E };
```

---

## 5. Naming Conventions & Organization

Follow consistent naming patterns across all project layers:

| Component Type | Naming Convention | Example |
| :--- | :--- | :--- |
| **React Components** | PascalCase | `VoiceOrb.tsx`, `ChatMessage.tsx` |
| **Custom Hooks** | camelCase (`use...`) | `useVoiceSession.ts`, `useHardwareStatus.ts` |
| **Zustand Stores** | camelCase (`use...Store`)| `useVoiceStore.ts`, `useModelStore.ts` |
| **Services / Classes** | PascalCase | `ModelDownloader.ts`, `SentenceChunker.ts` |
| **Interfaces / Contracts** | PascalCase (`I...` or noun) | `IModelRuntime.ts`, `ToolManifest.ts` |
| **Types / Enums** | PascalCase | `SessionStatus`, `HardwareTier` |
| **Constants** | UPPER_SNAKE_CASE | `DEFAULT_CONTEXT_SIZE`, `MAX_AUDIO_SAMPLE_RATE` |
| **Utility Functions** | camelCase | `formatDuration()`, `sanitizePrompt()` |

---

## 6. Code Duplication (DRY) vs. Premature Abstraction

- **Rule of Three**: Only extract a reusable abstraction when a piece of logic is duplicated across at least three distinct call sites.
- **Cohesion First**: Avoid "utility dumping grounds" (`utils.ts` with 50 unrelated functions). Organize utilities by domain: `audioUtils.ts`, `fileUtils.ts`, `stringUtils.ts`.
- **Reusable UI**: Common UI elements (buttons, cards, badges, dialogs) must be imported from `src/shared/ui/`, never duplicated inline within screens.

---

## 7. Static Analysis & Formatting Commands

The codebase enforces strict linting and formatting standards:

```bash
# 1. Typecheck the entire TypeScript codebase
npm run typecheck

# 2. Run ESLint rules over src/ and tests/
npm run lint

# 3. Automatically fix ESLint violations where possible
npm run lint:fix

# 4. Check Prettier formatting
npm run format:check
```

---

## 8. Anti-Patterns & Mistakes to Avoid

| Anti-Pattern | Why it is Forbidden | Proper Solution |
| :--- | :--- | :--- |
| **God Components** | 1000-line screen doing network, audio, state, and rendering. | Extract modular sub-components and custom hooks. |
| **Magic Numbers** | `if (timeout > 48000)` without explanation. | Define named constants: `const AUDIO_SAMPLE_RATE_HZ = 48000;`. |
| **Non-exhaustive switch** | Adding a new enum state silently breaks unhandled cases. | Use TypeScript `assertNever(x: never): never` in default branches. |
| **Direct State Mutation** | Mutating array in-place breaks React re-renders. | Use immutable operations: `[...items, newItem]`. |

---

## 9. Verification Checklist

- [ ] Does `npm run typecheck` complete with zero errors?
- [ ] Does `npm run lint` report zero warnings and zero errors?
- [ ] Are all functions under 60 lines and files under 500 lines?
- [ ] Is every catch block logging or handling the caught exception?
- [ ] Are all constants declared in UPPER_SNAKE_CASE with self-documenting names?
