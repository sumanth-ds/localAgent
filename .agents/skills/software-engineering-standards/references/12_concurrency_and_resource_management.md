# Concurrency and Resource Management Standards

## 1. Structured Concurrency & Async Safety

Concurrent execution across React Native JavaScript, native Kotlin services, and C++ POSIX threads requires disciplined synchronization:

```text
┌────────────────────────────────────────────────────────┐
│ Concurrency Boundaries                                 │
├─────────────────────┬──────────────────────────────────┤
│ React Native (JS)   │ Single event loop, Promises,     │
│                     │ AbortController cancellation     │
├─────────────────────┼──────────────────────────────────┤
│ Native Android (JVM)│ Kotlin Coroutines, CoroutineScope│
│                     │ Dispatchers.IO, Dispatchers.Main │
├─────────────────────┼──────────────────────────────────┤
│ Native C++ (NDK)    │ POSIX threads (pthread), std::mutex,│
│                     │ Atomic variables (std::atomic)   │
└─────────────────────┴──────────────────────────────────┘
```

---

## 2. Cancellation Propagation & User Interruption (Barge-In)

The most critical concurrency requirement in a voice agent is **immediate cancellation of downstream pipelines when interrupted**:

```typescript
// Standard Cancellation Flow via AbortController
export class VoiceTurnCoordinator {
  private activeAbortController: AbortController | null = null;

  public async startTurn(userInput: string): Promise<void> {
    // 1. Cancel any existing in-flight turn
    this.cancelActiveTurn('New turn initiated');

    // 2. Spawn fresh controller for the new turn
    const controller = new AbortController();
    this.activeAbortController = controller;

    try {
      await this.orchestrator.executeTurn(userInput, {
        signal: controller.signal,
      });
    } catch (error) {
      if (controller.signal.aborted) {
        logger.info('Turn successfully aborted by user barge-in');
        return;
      }
      throw error;
    } finally {
      if (this.activeAbortController === controller) {
        this.activeAbortController = null;
      }
    }
  }

  public cancelActiveTurn(reason: string): void {
    if (this.activeAbortController) {
      this.activeAbortController.abort(reason);
      this.activeAbortController = null;
      this.audioPlayer.stopImmediately(); // Mute audio instantly
    }
  }
}
```

### Cancellation Requirements:
1. Every async operation in the pipeline (LLM token generation, tool calling, TTS synthesis) must accept and monitor an `AbortSignal`.
2. When the signal fires:
   - Break the token generator loop immediately (`break`).
   - Stop audio playback buffer draining in `< 50ms`.
   - Never write aborted responses into the conversation history store.

---

## 3. Kotlin Coroutine Best Practices

For native Android code in `modules/`:
1. **Never use `GlobalScope`**:
   - `GlobalScope.launch` causes memory leaks because jobs outlive component lifecycles.
   - Bind coroutines to lifecycle scopes: `CoroutineScope(Dispatchers.IO + SupervisorJob())`.
2. **Correct Dispatcher Selection**:
   - `Dispatchers.Main`: UI updates and Android View manipulation only.
   - `Dispatchers.IO`: File I/O, SQLite operations, socket communication, reading model files.
   - `Dispatchers.Default`: CPU-heavy tasks like text parsing, JSON formatting, or array manipulation.
3. **Handle Cancellation Gracefully**:
   - Check `isActive` in long-running loops or call `yield()`.
   - Always catch `CancellationException` and rethrow it so coroutine cancellation propagates up the hierarchy.

---

## 4. Resource Ownership & Deterministic Cleanup

Mobile operating systems severely penalize unreleased native resources:
1. **File Handles & Streams**:
   - Always wrap file reads and streams in `try...finally` or auto-closable constructs.
   - Ensure temporary audio recording cache files (`.wav`, `.pcm`) are deleted when no longer needed.
2. **Database Transactions**:
   - Multi-statement SQLite updates must be wrapped in explicit transactions (`db.transactionAsync`).
   - If an error occurs, the transaction must roll back cleanly without leaving locked tables.
3. **Microphone Hardware Ownership**:
   - `AudioRecord` native hardware must be released when the session ends or when the app loses audio focus.
   - Register an `AudioManager.OnAudioFocusChangeListener` to pause voice capture when incoming phone calls arrive.

---

## 5. Anti-Patterns & Mistakes to Avoid

| Anti-Pattern | Concurrency Bug | Proper Practice |
| :--- | :--- | :--- |
| **Uncancellable Promise chains** | Agent continues speaking after user tries to interrupt. | Pass `AbortSignal` through all async layers. |
| **Using GlobalScope in Android** | Coroutine continues running indefinitely in background. | Use structured `CoroutineScope` with explicit cancellation. |
| **Blocking JS thread with heavy loops** | Freezes the React Native UI and animations. | Offload CPU-heavy parsing to native modules or chunk it. |
| **Not releasing AudioRecord** | Blocks microphone hardware from other system apps. | Always call `stop()` and `release()` in cleanup hooks. |

---

## 6. Verification Checklist

- [ ] Does user barge-in trigger immediate cancellation of in-flight LLM calls?
- [ ] Does audio playback cease in < 50ms upon cancellation?
- [ ] Are all native coroutines tied to lifecycle scopes (zero `GlobalScope`)?
- [ ] Are database operations wrapped in transactional boundaries?
- [ ] Are temporary audio recording files cleaned up after transcription?
