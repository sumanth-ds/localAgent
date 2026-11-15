# Background Download System

Resumable, background-capable downloads for LLM models and speech models.

## Goals

- Show real byte progress for every model download in Settings.
- Let users pause, resume, cancel, and retry without losing bytes already written.
- Keep transfers running when the user leaves the screen, backgrounds the app, or
  swipes it out of Recents.
- Use one presentation component so LLM, speech, and future settings downloads
  look and behave the same.

## Architecture

```
Settings screens (LLM / voice)
        │  subscribe
        ▼
useDownloadStore (zustand)  ◀── single source of truth for progress
        ▲
        │  writes / polls
DownloadManager (JS)        ── persists downloads/jobs.json
        │
        ├── Android: NativeBackgroundDownloader (foreground Service)
        └── Other/dev: expo-file-system DownloadResumable fallback
```

### JS layer

| File | Responsibility |
| --- | --- |
| `src/engine/downloads/types.ts` | Shared `DownloadJob`, `DownloadStatus`, `DownloadRequest`. |
| `src/engine/downloads/DownloadManager.ts` | Starts, pauses, resumes, cancels, rehydrates, persists and polls jobs. Singleton `downloadManager`. |
| `src/engine/downloads/downloadUtils.ts` | Status mapping, percent/byte/speed formatting, multi-file aggregation. |
| `src/state/useDownloadStore.ts` | Screen-independent job map consumed by every settings screen. |
| `src/presentation/screens/settings/components/SettingsDownloadProgress.tsx` | Uniform progress bar + Pause/Resume/Cancel/Retry controls. |

`DownloadManager.start({ id, kind, url, fileName, relativeDirectory, ... })`
returns immediately. Callers that need to verify/install the finished file can
`await downloadManager.waitForCompletion(id)`.

Job ids are stable and namespaced:

- LLM: `llm-model:<modelId>`
- Speech: `speech-model:<modelId>:<fileIndex>`

### Android native layer

`modules/expo-background-downloader` exposes `ExpoBackgroundDownloader`:

| Method | Purpose |
| --- | --- |
| `enqueue(id, url, fileName, relativeDirectory, title, description, expectedBytes)` | Creates a job and starts a worker thread. |
| `query(id)` / `list()` | Reads live byte/status snapshots. |
| `pause(id)` / `resume(id)` / `cancel(id)` / `remove(id)` | Job controls. |

- `DownloadService` is a `dataSync` foreground service so Android keeps the
  process alive while a transfer is active.
- `DownloadRegistry` owns worker threads and `HttpURLConnection` handles. It
  writes to `<app filesDir>/<relativeDirectory>/<fileName>.part`, then renames to
  the final name on success.
- Resume uses HTTP `Range` requests. If the origin ignores `Range` (HTTP 200) or
  returns `416`, the partial file is discarded and the transfer restarts safely.
- Pause disconnects the socket; a resume that races with the worker teardown
  restarts the worker instead of leaving a job stuck in `downloading`.
- `DownloadStore` persists a native journal in `SharedPreferences`, so transfers
  can be re-attached after process recreation.
- `DownloadNotifier` posts one aggregate notification with Pause all / Resume
  all / Cancel all actions. The notification is best-effort: denied
  `POST_NOTIFICATIONS` never stops a transfer.

## Lifecycle behaviour

1. **Screen navigation** – the store and native service outlive the screen, so
   progress is still correct when the screen is reopened.
2. **App backgrounded** – the foreground service keeps transferring.
3. **App swiped from Recents** – `android:stopWithTask="false"` keeps the service
   alive; `App.tsx` calls `downloadManager.hydrate()` and
   `modelDownloader.recoverPendingDownloads()` on the next launch.
4. **Process killed / device rebooted** – the native journal and
   `downloads/jobs.json` are restored. Active jobs resume from the `.part` file;
   completed-but-uninstalled jobs are finalized by the owning downloader.
5. **Paused jobs** – intentionally not auto-resumed. The screen shows Resume.

Force-stopping the app from Android Settings is the only case where an active
transfer cannot continue; it remains resumable from the `.part` file.

## Verification and install stay separate

`DownloadManager` only owns the byte transfer. Integrity checks remain with the
existing owners:

- `src/engine/ai/ModelDownloader.ts` verifies the GGUF signature/SHA-256 and
  moves the staged file into `models/<file>.gguf`.
- `src/speech/models/SpeechModelDownloader.ts` + `SpeechModelInstaller.ts` verify
  and install speech files from `speech-models/.tmp/<modelId>`.

This keeps transfer orchestration reusable while catalog-specific validation is
unchanged.

## Concurrency guarantees

- `DownloadManager` is the only writer of job state; screens read the store.
- `ModelDownloader` and `SpeechModelDownloader` keep one pipeline per model, so
  tapping Resume while a paused transfer is still awaiting its socket joins the
  existing run instead of verifying/installing the file twice.
- `SpeechModelDownloader` persists the full file manifest on every job
  (`metadata.files` + `metadata.destDir`). Resuming after a restart therefore
  downloads files that were never started, not just the paused one.
- `SpeechModelInstaller.install()` shares one in-flight install per
  `modelId@version` and treats an already-`READY` model as installed, so a
  background recovery racing a foreground screen is idempotent.
- Replaced native jobs (retry with the same job id) restart the worker once the
  old thread unwinds, so a job never stays in `downloading` without a worker.

## Permissions

The module manifest declares:

- `INTERNET`
- `ACCESS_NETWORK_STATE`
- `FOREGROUND_SERVICE`
- `FOREGROUND_SERVICE_DATA_SYNC`
- `POST_NOTIFICATIONS`
- `WAKE_LOCK`

`app.json` also lists the foreground/notification permissions for prebuilds.

## Fallback

On iOS, web, or a dev client built before the native module was linked,
`requireNativeModule` returns `null`. `DownloadManager` then uses
`expo-file-system` `DownloadResumable`. Pause/resume works in memory for the
current session only; progress still flows through the same store and UI.
