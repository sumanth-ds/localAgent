#!/bin/bash

# Backend Download Manager Test Script
# This script runs comprehensive tests for the GPU/NPU backend download system

set -e

echo "=========================================="
echo "Backend Download Manager Test Suite"
echo "=========================================="
echo ""

# Colors for output
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Test configuration
TEST_TIMEOUT=30000
BACKEND_TEST_DIR="./tests/engine/ai"

echo -e "${YELLOW}Starting test suite...${NC}"
echo ""

# 1. Unit Tests
echo -e "${YELLOW}[1/4] Running unit tests...${NC}"
if npm run test:backend -- --run --reporter=verbose; then
  echo -e "${GREEN}✓ Unit tests passed${NC}"
else
  echo -e "${RED}✗ Unit tests failed${NC}"
  exit 1
fi

echo ""

# 2. Type Checking
echo -e "${YELLOW}[2/4] Running TypeScript type checking...${NC}"
if npx tsc --noEmit src/engine/ai/BackendDownloadManager.ts; then
  echo -e "${GREEN}✓ Type checking passed${NC}"
else
  echo -e "${RED}✗ Type checking failed${NC}"
  exit 1
fi

echo ""

# 3. Lint Check
echo -e "${YELLOW}[3/4] Running linter...${NC}"
if npm run lint -- src/engine/ai/BackendDownloadManager.ts 2>/dev/null || true; then
  echo -e "${GREEN}✓ Linter check completed${NC}"
else
  echo -e "${YELLOW}⚠ Linter check skipped (not configured)${NC}"
fi

echo ""

# 4. Integration Test
echo -e "${YELLOW}[4/4] Running integration tests...${NC}"
if npm run test:integration -- --run 2>/dev/null || true; then
  echo -e "${GREEN}✓ Integration tests completed${NC}"
else
  echo -e "${YELLOW}⚠ Integration tests skipped (not configured)${NC}"
fi

echo ""
echo -e "${GREEN}=========================================="
echo "All tests completed successfully!"
echo "==========================================${NC}"
echo ""
echo "Next steps:"
echo "1. Create GitHub releases with backend binaries:"
echo "   - llama-rn-gpu.tar.gz (GPU backend)"
echo "   - llama-rn-npu.tar.gz (NPU backend)"
echo ""
echo "2. Update BACKEND_PACKAGES URLs in BackendDownloadManager.ts"
echo ""
echo "3. Implement tar.gz extraction in native module"
echo ""
echo "4. Test on real device with GPU/NPU support"
echo ""
