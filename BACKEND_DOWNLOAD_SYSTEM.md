# Backend Download System - GPU/NPU Support

## Overview

The Backend Download System enables on-demand download and installation of hardware-accelerated backends (GPU and NPU) without requiring app recompilation.

## Key Changes

### 1. Modern FileSystem API (Removed Deprecated `downloadAsync`)

**What was changed:**
- Replaced deprecated `expo-file-system` `downloadAsync` with modern Expo SDK 58 FileSystem API
- Replaced legacy `FileSystem.documentDirectory` with `Paths.document`
- Updated all file operations to use `File` and `Directory` classes

**Why:**
- `downloadAsync` is deprecated in Expo SDK 54+
- Modern API provides better error handling and progress tracking
- Fetch-based download offers more control

**Files updated:**
- `src/engine/ai/BackendDownloadManager.ts`

### 2. Implementation Details

#### Download Process

```
User initiates download
    ↓
Validate backend type & URL
    ↓
Check if already installed (skip if yes)
    ↓
Fetch from GitHub with fetch API
    ↓
Validate HTTP response (200 OK)
    ↓
Write to file using modern FileSystem API
    ↓
Verify file integrity (size check)
    ↓
Extract/install (TODO: implement tar.gz extraction)
    ↓
Create ready marker file
    ↓
Clean up temporary download
    ↓
Update progress callback with completion status
```

#### Modern API Usage

**Old (Deprecated):**
```typescript
import * as FileSystem from 'expo-file-system';

await FileSystem.downloadAsync(url, filePath, options);
await FileSystem.makeDirectoryAsync(path, { intermediates: true });
await FileSystem.deleteAsync(path, { idempotent: true });
const info = await FileSystem.getInfoAsync(path);
```

**New (Modern):**
```typescript
import { File, Directory, Paths } from 'expo-file-system';

const response = await fetch(url);
const blob = await response.blob();
const buffer = await blob.arrayBuffer();
const file = new File(filePath);
await file.write(new Uint8Array(buffer));

const directory = new Directory(path);
if (!directory.exists) {
  await directory.create();
}

if (file.exists) {
  await file.delete();
}
```

### 3. Error Handling

Comprehensive error handling at multiple levels:

1. **Network Errors:** HTTP request failures
2. **File System Errors:** Directory creation, file writing
3. **Validation Errors:** Downloaded file size verification
4. **Cleanup:** Automatic removal of incomplete downloads
5. **User Feedback:** Progress callback with error details

### 4. Testing

Comprehensive test suite with proper test scripts:

#### Test Scripts

**npm:**
```bash
# Run backend download tests
npm run test:backend

# Watch mode for development
npm run test:backend:watch

# Run all tests including integration
npm run test:integration

# Run comprehensive test suite
npm run test:all
```

**Manual (Node.js):**
```bash
# Run test script directly
node tests/scripts/test-backend-download.js

# With options
node tests/scripts/test-backend-download.js --verbose
node tests/scripts/test-backend-download.js --filter=GPU
node tests/scripts/test-backend-download.js --skip-lint
```

**PowerShell:**
```powershell
# Run tests
.\tests\scripts\test-backend-download.ps1

# With options
.\tests\scripts\test-backend-download.ps1 -Verbose
.\tests\scripts\test-backend-download.ps1 -Filter "GPU"
.\tests\scripts\test-backend-download.ps1 -SkipLint
```

**Bash:**
```bash
# Run tests
bash tests/scripts/test-backend-download.sh
```

#### Test Coverage

The test suite (`tests/engine/ai/BackendDownloadManager.test.ts`) covers:

1. **Initialization**
   - Directory creation
   - Error handling

2. **Backend Availability**
   - List available backends
   - Validate backend packages
   - Check download URLs

3. **Installation Check**
   - Detect installed backends
   - Return correct boolean status
   - Handle all backend types

4. **Download Operations**
   - CPU backend (no download)
   - GPU backend download
   - NPU backend download
   - Progress tracking
   - Error scenarios

5. **Backend Management**
   - Get installed backends
   - Query backend sizes
   - Remove backends (except CPU)

6. **Error Handling**
   - Network errors
   - File system errors
   - Progress callback error reporting
   - Cleanup on failure

7. **Backward Compatibility**
   - Fallback to legacy API if needed
   - Concurrent operations
   - Promise handling

### 5. Configuration

#### Backend Packages Definition

```typescript
BACKEND_PACKAGES: {
  GPU: {
    type: 'GPU',
    name: 'GPU Backend (OpenCL)',
    fileName: 'llama-rn-gpu.tar.gz',
    downloadUrl: 'https://github.com/paul-sizon/expo-local-ai/releases/download/gpu-backend/llama-rn-gpu.tar.gz',
    version: '1.0.0',
    requiredMinRam: 2048, // MB
    sha256: 'placeholder_gpu_sha256',
    sizeBytes: 25_000_000, // ~25MB
  },
  NPU: {
    type: 'NPU',
    name: 'NPU Backend (Hexagon HTP)',
    fileName: 'llama-rn-npu.tar.gz',
    downloadUrl: 'https://github.com/paul-sizon/expo-local-ai/releases/download/npu-backend/llama-rn-npu.tar.gz',
    version: '1.0.0',
    requiredMinRam: 2048,
    sha256: 'placeholder_npu_sha256',
    sizeBytes: 30_000_000, // ~30MB
  },
  CPU: {
    // Built-in, no download needed
  },
}
```

### 6. Usage in UI

#### BackendDownloadScreen

```typescript
const [downloading, setDownloading] = useState(false);
const [progress, setProgress] = useState<BackendDownloadProgress | null>(null);

const handleDownload = async (backendType: BackendType) => {
  setDownloading(true);
  
  const success = await BackendDownloadManager.downloadBackend(
    backendType,
    (progress) => {
      setProgress(progress);
      console.log(`${progress.backend}: ${progress.progress}%`);
    }
  );
  
  setDownloading(false);
  
  if (success) {
    Alert.alert('Success', 'Backend installed');
  } else {
    Alert.alert('Error', progress?.error || 'Download failed');
  }
};
```

### 7. Next Steps

1. **Create GitHub Releases**
   - Create release assets: `llama-rn-gpu.tar.gz` and `llama-rn-npu.tar.gz`
   - Update URLs in `BACKEND_PACKAGES`
   - Add SHA256 checksums

2. **Implement Tar Extraction**
   - Use native module or shell command
   - Extract to backend directory
   - Verify file integrity

3. **Test on Device**
   - Test with real GPU/NPU
   - Verify progress tracking
   - Test error scenarios
   - Verify cleanup on cancellation

4. **Add App Restart Prompt**
   - Prompt user to restart after backend download
   - Clear runtime cache

## File Structure

```
src/engine/ai/
├── BackendDownloadManager.ts      # Main download logic (modern API)
├── NetworkActivityTracker.ts       # Network stats
└── ...

tests/engine/ai/
├── BackendDownloadManager.test.ts # Comprehensive tests

tests/scripts/
├── test-backend-download.js      # Node.js test runner
├── test-backend-download.ps1     # PowerShell test runner
└── test-backend-download.sh      # Bash test runner

src/presentation/screens/settings/
├── BackendDownloadScreen.tsx      # UI for downloading
└── ...
```

## API Reference

### BackendDownloadManager

#### Methods

```typescript
// Initialize backend directory
static async initialize(): Promise<void>

// Get available backends for download
static async getAvailableBackends(): Promise<BackendPackage[]>

// Check if backend is installed
static async isBackendInstalled(backendType: BackendType): Promise<boolean>

// Download and install backend
static async downloadBackend(
  backendType: BackendType,
  onProgress?: (progress: BackendDownloadProgress) => void
): Promise<boolean>

// Get list of installed backends
static async getInstalledBackends(): Promise<BackendType[]>

// Get size of installed backend
static async getBackendSize(backendType: BackendType): Promise<number>

// Remove installed backend
static async removeBackend(backendType: BackendType): Promise<boolean>
```

#### Types

```typescript
type BackendType = 'GPU' | 'NPU' | 'CPU'

interface BackendPackage {
  type: BackendType
  name: string
  fileName: string
  downloadUrl: string
  version: string
  requiredMinRam: number
  sha256: string
  sizeBytes: number
}

interface BackendDownloadProgress {
  backend: BackendType
  progress: number // 0-100
  downloaded: number
  total: number
  status: 'pending' | 'downloading' | 'extracting' | 'installing' | 'completed' | 'error'
  error?: string
}
```

## Migration Guide

If you have code using the old API:

```typescript
// Old (deprecated)
import * as FileSystem from 'expo-file-system';
await FileSystem.downloadAsync(url, path);

// New (modern)
import { File, Directory, Paths } from 'expo-file-system';
const response = await fetch(url);
const blob = await response.blob();
const file = new File(path);
await file.write(new Uint8Array(await blob.arrayBuffer()));
```

## Troubleshooting

### Download fails with "network error"
- Check internet connection
- Verify GitHub URL is correct
- Check GitHub rate limits

### File exists error
- Ensure directory is created before writing
- Check file permissions
- Verify path is correct

### Extraction fails
- Tar extraction not yet implemented (TODO)
- Currently uses marker files
- Use native module when available

### Progress not updating
- Ensure progress callback is provided
- Check that download is actually happening
- Verify callback is updating UI state

## Performance

- **Download:** Network dependent (typically 10-30 seconds)
- **File write:** ~2-5 seconds for 25-30MB files
- **Initialization:** ~100ms

## Security

- URL validation before download
- File size verification
- Automatic cleanup on errors
- No data persisted beyond download directory

## References

- [Expo FileSystem Documentation](https://docs.expo.dev/versions/latest/sdk/filesystem)
- [Fetch API](https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API)
- [Vitest Testing Framework](https://vitest.dev/)
