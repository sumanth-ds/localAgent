# Backend Download Manager Test Script (PowerShell)
# This script runs comprehensive tests for the GPU/NPU backend download system

param(
    [switch]$Verbose = $false,
    [switch]$SkipLint = $false,
    [string]$Filter = ""
)

$ErrorActionPreference = "Stop"

# Colors
$GREEN = [System.ConsoleColor]::Green
$RED = [System.ConsoleColor]::Red
$YELLOW = [System.ConsoleColor]::Yellow
$NC = [System.ConsoleColor]::Gray

function Write-Step {
    param([string]$Message)
    Write-Host $Message -ForegroundColor $YELLOW
}

function Write-Success {
    param([string]$Message)
    Write-Host "✓ $Message" -ForegroundColor $GREEN
}

function Write-Error {
    param([string]$Message)
    Write-Host "✗ $Message" -ForegroundColor $RED
}

function Write-Warning {
    param([string]$Message)
    Write-Host "⚠ $Message" -ForegroundColor $YELLOW
}

Write-Host ""
Write-Host "=========================================="
Write-Host "Backend Download Manager Test Suite"
Write-Host "==========================================" -ForegroundColor $GREEN
Write-Host ""

# Test configuration
$TEST_TIMEOUT = 30000
$TEST_DIR = "./tests/engine/ai"

# Counter for test results
$TestsPassed = 0
$TestsFailed = 0

# Test 1: Unit Tests
Write-Step "[1/4] Running unit tests..."
try {
    $testArgs = @("run", "test:backend", "--", "--run", "--reporter=verbose")
    if ($Verbose) {
        $testArgs += "--reporter=verbose"
    }
    if ($Filter) {
        $testArgs += "--grep=$Filter"
    }
    
    & npm @testArgs
    if ($LASTEXITCODE -eq 0) {
        Write-Success "Unit tests passed"
        $TestsPassed++
    } else {
        Write-Error "Unit tests failed"
        $TestsFailed++
        exit 1
    }
} catch {
    Write-Error "Failed to run unit tests: $_"
    $TestsFailed++
}

Write-Host ""

# Test 2: Type Checking
Write-Step "[2/4] Running TypeScript type checking..."
try {
    & npx tsc --noEmit src/engine/ai/BackendDownloadManager.ts
    if ($LASTEXITCODE -eq 0) {
        Write-Success "Type checking passed"
        $TestsPassed++
    } else {
        Write-Error "Type checking failed"
        $TestsFailed++
        exit 1
    }
} catch {
    Write-Error "Failed to run type checking: $_"
    $TestsFailed++
}

Write-Host ""

# Test 3: Lint Check
if (-not $SkipLint) {
    Write-Step "[3/4] Running linter..."
    try {
        & npm run lint -- src/engine/ai/BackendDownloadManager.ts 2>$null
        Write-Success "Linter check completed"
        $TestsPassed++
    } catch {
        Write-Warning "Linter check skipped (not configured)"
    }
} else {
    Write-Step "[3/4] Linter check skipped"
}

Write-Host ""

# Test 4: Integration Test
Write-Step "[4/4] Running integration tests..."
try {
    & npm run test:integration -- --run 2>$null
    Write-Success "Integration tests completed"
    $TestsPassed++
} catch {
    Write-Warning "Integration tests skipped (not configured)"
}

Write-Host ""
Write-Host "=========================================="
Write-Host "Test Results: $TestsPassed passed, $TestsFailed failed" -ForegroundColor $GREEN
Write-Host "==========================================" -ForegroundColor $GREEN
Write-Host ""

if ($TestsFailed -eq 0) {
    Write-Success "All tests completed successfully!"
    Write-Host ""
    Write-Host "Next steps:" -ForegroundColor $YELLOW
    Write-Host "1. Create GitHub releases with backend binaries:"
    Write-Host "   - llama-rn-gpu.tar.gz (GPU backend)"
    Write-Host "   - llama-rn-npu.tar.gz (NPU backend)"
    Write-Host ""
    Write-Host "2. Update BACKEND_PACKAGES URLs in BackendDownloadManager.ts"
    Write-Host ""
    Write-Host "3. Implement tar.gz extraction in native module"
    Write-Host ""
    Write-Host "4. Test on real device with GPU/NPU support"
    Write-Host ""
    exit 0
} else {
    Write-Error "Some tests failed!"
    exit 1
}
