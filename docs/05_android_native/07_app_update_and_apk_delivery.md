# DOC-NAT-007: In-App Update & Release APK Delivery

| Field | Value |
| :--- | :--- |
| Document ID | `DOC-NAT-007` |
| Status | Approved |
| Version | 1.0.0 |
| Owner | Android Native / Release Engineering |

## 1. Purpose

K Voice ships as a sideloaded, signed APK. This specification defines how the app
checks GitHub Releases and downloads **only** the signed `app-release.apk`
through Android's system `DownloadManager`, so transfers continue in the
background and expose real byte progress.

## 2. Components

| Layer | Location | Responsibility |
| :--- | :--- | :--- |
| Native bridge | `modules/expo-apk-updater/` | `enqueue`, `query`, `cancel`, `install`, install-permission helpers |
| Release lookup | `src/engine/updates/ReleaseUpdateService.ts` | GitHub `releases/latest`, 20s timeout, cache, error mapping |
| Pure helpers | `src/engine/updates/releaseUtils.ts` | Version compare, asset filtering, status mapping, formatting |
| Download lifecycle | `src/engine/updates/ApkDownloadManager.ts` | Persisted job, polling, verification, foreground fallback |
| Shared state | `src/state/useApkUpdateStore.ts` | Screen-independent job state |
| UI | `src/features/settings/hooks/useAppUpdate.ts`, `src/presentation/screens/settings/AppUpdateScreen.tsx` | Settings → App Updates |

## 3. Asset Selection Rules

A GitHub release asset is eligible only when all of the following hold:

1. The filename ends in `.apk`.
2. The download URL uses `https://`.
3. The filename does not contain `debug`.
4. The filename does not contain `unsigned`.

`app-release.apk` is preferred, then any filename containing `release`. If no
eligible asset exists, the update check fails with a `no_apk` error instead of
falling back to a developer build.

## 4. Download Lifecycle

1. `DownloadManager.Request` stores the file in the app-specific external
   `Download/` directory and shows the standard system notification.
2. Job metadata (`version`, URL, `downloadId`, bytes, status) is written to
   `documentDirectory/apk-updates/job.json`.
3. The app polls the native snapshot every 750 ms and re-queries on resume via
   `AppState`, so navigating away never loses progress.
4. On `STATUS_SUCCESSFUL`, the APK is verified (non-empty, size within 1 KiB of
   the release asset, ZIP/APK header `PK`), then marked `completed`.
5. Installation uses a `FileProvider` URI and `ACTION_VIEW` with
   `application/vnd.android.package-archive`.
6. Once the installed version equals the completed job's version, the stale job
   and APK are removed on the next launch.

Non-Android or unlinked environments fall back to `FileSystem.DownloadResumable`
in the foreground; the UI states that background downloads require the Android
build.

## 5. Configuration

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `EXPO_PUBLIC_UPDATE_REPO` | `sumanth-ds/localAgent` | `owner/repo` used for `releases/latest` |
| `EXPO_PUBLIC_GITHUB_TOKEN` | unset | Read-only token for private repositories |

`EXPO_PUBLIC_*` values are embedded at build time, so set them before
`expo run:android` / EAS build. For a private repository without a token the
GitHub API returns `404`, which the UI reports as “no published release found”.

## 6. Release Requirements

- Publish a GitHub Release whose tag matches `v*` (for example `v1.0.2`).
- Attach the signed `android/app/build/outputs/apk/release/app-release.apk`.
- Bump `expo.version` in `app.json` for the new build so version comparison
  reports the update correctly.
- The release APK must be signed with the same key as the installed app,
  otherwise Android rejects the install.

## 7. Permissions

- `REQUEST_INSTALL_PACKAGES` is declared by the module manifest and the app
  manifest.
- On Android 8+, the first install attempt may return `permission_required` and
  open “Install unknown apps”. Returning to the app clears the notice once the
  permission is granted, and the user taps **Install update** again.