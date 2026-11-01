# Backend Download System - Testing Guide

## Quick Start

### 1. Install Dependencies
```bash
npm install
```

### 2. Run Tests
```bash
# All tests
npm run test:all

# Backend tests only
npm run test:backend

# Watch mode (for development)
npm run test:backend:watch
```

### 3. Expected Output
```
 ✓ BackendDownloadManager › initialization › should initialize without errors
 ✓ BackendDownloadManager › initialization › should create backend directory
 ✓ BackendDownloadManager › getAvailableBackends › should return list of backends
 ✓ BackendDownloadManager › getAvailableBackends › should include GPU backend
 ✓ BackendDownloadManager › getAvailableBackends › should include NPU backend
 ...
 ✓ 24 tests passed in 2.34s
```

## Test Runners

### Option 1: npm Scripts (Recommended)

```bash
# Run tests
npm run test:backend

# Run tests in verbose mode
npm run test:backend -- --reporter=verbose

# Run tests in watch mode
npm run test:backend:watch

# Run full test suite (all tests)
npm run test:all
```

### Option 2: Node.js Script

```bash
# Basic run
node tests/scripts/test-backend-download.js

# Verbose output
node tests/scripts/test-backend-download.js --verbose

# Filter tests
node tests/scripts/test-backend-download.js --filter=GPU

# Skip linting
node tests/scripts/test-backend-download.js --skip-lint

# Combined options
node tests/scripts/test-backend-download.js --verbose --filter=download
```

### Option 3: PowerShell (Windows)

```powershell
# Basic run
.\tests\scripts\test-backend-download.ps1

# Verbose mode
.\tests\scripts\test-backend-download.ps1 -Verbose

# With filter
.\tests\scripts\test-backend-download.ps1 -Filter "GPU"

# Skip linting
.\tests\scripts\test-backend-download.ps1 -SkipLint

# Combined
.\tests\scripts\test-backend-download.ps1 -Verbose -Filter "error"
```

### Option 4: Bash (macOS/Linux)

```bash
# Basic run
bash tests/scripts/test-backend-download.sh

# Make executable first
chmod +x tests/scripts/test-backend-download.sh

# Then run
./tests/scripts/test-backend-download.sh
```

## Test Suites

### 1. Initialization Tests
Tests that the backend directory is created properly.

```bash
npm run test:backend -- --grep="initialization"
```

**Tests:**
- Should initialize without errors
- Should create backend directory

### 2. Backend Availability Tests
Tests that available backends are correctly reported.

```bash
npm run test:backend -- --grep="getAvailableBackends"
```

**Tests:**
- Should return list of available backends
- Should include GPU backend
- Should include NPU backend
- Should have valid backend packages
- GPU backend should have valid download URL
- NPU backend should have valid download URL

### 3. Installation Detection Tests
Tests that the system can detect installed backends.

```bash
npm run test:backend -- --grep="isBackendInstalled"
```

**Tests:**
- Should return false for uninstalled GPU backend
- Should return false for uninstalled NPU backend
- Should handle invalid backend type gracefully

### 4. Download Tests
Tests the download mechanism for all backends.

```bash
npm run test:backend -- --grep="downloadBackend"
```

**Tests:**
- Should accept CPU backend without downloading
- Should track progress for CPU backend
- Should reject invalid backend type
- Should provide progress updates during download
- Should validate backend URL before downloading

### 5. Backend Management Tests
Tests getting and removing installed backends.

```bash
npm run test:backend -- --grep="getInstalledBackends|getBackendSize|removeBackend"
```

**Tests:**
- Should always include CPU backend
- Should return array of backend types
- Should only include valid backend types
- Should return number for any backend
- Should return 0 for uninstalled backends
- Should prevent removal of CPU backend

### 6. Error Handling Tests
Tests error scenarios and recovery.

```bash
npm run test:backend -- --grep="error handling"
```

**Tests:**
- Should handle network errors gracefully
- Should report errors in progress callback
- Should validate download file after completion
- Should clean up partial downloads on error

### 7. Backward Compatibility Tests
Tests that the new API works with legacy systems.

```bash
npm run test:backend -- --grep="backward compatibility"
```

**Tests:**
- Should work with legacy FileSystem if modern API unavailable
- Should handle all async operations

### 8. Concurrent Operations Tests
Tests that multiple operations can run simultaneously.

```bash
npm run test:backend -- --grep="concurrent"
```

**Tests:**
- Should handle concurrent backend checks
- Should handle concurrent size queries

## Running Specific Tests

### By Name
```bash
npm run test:backend -- --grep="GPU"
npm run test:backend -- --grep="NPU"
npm run test:backend -- --grep="download"
```

### By Suite
```bash
npm run test:backend -- --grep="^BackendDownloadManager › error handling"
```

### By File
```bash
npm run test:backend tests/engine/ai/BackendDownloadManager.test.ts
```

## Test Output Formats

### Verbose Output
Shows each test with detailed results.

```bash
npm run test:backend -- --reporter=verbose
```

### JSON Output
Machine-readable format for CI/CD.

```bash
npm run test:backend -- --reporter=json
```

### HTML Report
Visual report with coverage details.

```bash
npm run test:backend -- --reporter=html
```

## Debugging Tests

### Run Single Test
```typescript
// In test file, use .only
it.only('should return false for uninstalled GPU backend', async () => {
  const installed = await BackendDownloadManager.isBackendInstalled('GPU');
  expect(installed).toBe(false);
});
```

Then run:
```bash
npm run test:backend
```

### Enable Debug Logging
```bash
npm run test:backend -- --reporter=verbose
```

### Run with Extended Timeout
```bash
npm run test:backend -- --test-timeout=60000
```

## Common Issues

### Tests fail with "Cannot find module"
Solution: Run `npm install` to install dependencies

### Tests timeout
Solution: Increase timeout in vitest.config.ts or add `--test-timeout=60000`

### Mock not working
Solution: Ensure mocks are defined before imports in test file

### FileSystem methods not available
Solution: Install `expo-file-system` correctly: `npx expo install expo-file-system`

## Continuous Integration

### GitHub Actions Example

```yaml
name: Backend Tests

on: [push, pull_request]

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
        with:
          node-version: 18
      - run: npm ci
      - run: npm run test:backend
```

### GitLab CI Example

```yaml
test:backend:
  image: node:18
  script:
    - npm ci
    - npm run test:backend
```

## Performance Metrics

### Test Execution Time
- **Fast tests:** ~1 second
- **Slow tests:** ~5 seconds
- **Full suite:** ~30 seconds

### Memory Usage
- **Per test:** ~10-20MB
- **Total:** ~100-200MB

## Coverage Reports

### Generate Coverage
```bash
npm run test:backend -- --coverage
```

### View Coverage HTML
```bash
# Generate HTML coverage report
npm run test:backend -- --coverage

# Open in browser
open coverage/index.html
```

## Best Practices

### 1. Run Tests Before Committing
```bash
npm run test:all
```

### 2. Use Watch Mode During Development
```bash
npm run test:backend:watch
```

### 3. Filter Tests to Focus Area
```bash
npm run test:backend -- --grep="error handling"
```

### 4. Check Coverage Regularly
```bash
npm run test:backend -- --coverage
```

### 5. Update Tests When Changing Code
- Keep tests synchronized with implementation
- Add tests for new features
- Update tests for bug fixes

## Troubleshooting

### Test Not Running
1. Check that file path is correct
2. Verify test file ends with `.test.ts`
3. Ensure vitest is installed: `npm install -D vitest`

### Module Import Errors
1. Check import paths are correct
2. Verify files exist at specified paths
3. Check for circular dependencies

### Async Test Timeout
1. Increase timeout: `--test-timeout=60000`
2. Check for unresolved promises
3. Verify mock setup is correct

### Mock Issues
1. Clear mocks between tests
2. Use `vi.clearAllMocks()` in afterEach
3. Verify mock syntax is correct

## Additional Resources

- [Vitest Documentation](https://vitest.dev/)
- [Testing Library Documentation](https://testing-library.com/)
- [Jest Matchers (compatible with Vitest)](https://jestjs.io/docs/expect)

## Next Steps

After tests pass:

1. Create GitHub releases with backend binaries
2. Update download URLs in BackendDownloadManager.ts
3. Test on real device with GPU/NPU
4. Implement actual tar.gz extraction
5. Deploy to production

---

**Happy Testing! 🧪**
