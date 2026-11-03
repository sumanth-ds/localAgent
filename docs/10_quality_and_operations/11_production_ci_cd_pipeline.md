# Production-Grade CI/CD Quality, Security & Testing Architecture

**Document ID:** DOC-OPS-011  
**Version:** 3.0.0  
**Status:** Active Production Quality Pipeline  
**Target Platform:** GitHub Actions (Ubuntu Hosted Runners)  
**Stack:** React Native 0.88 / Expo SDK 58 / TypeScript 5.3 / Node.js 22 / Android NDK C++20 / Kotlin 2.2 / JDK 17

---

## 1. Executive Summary

This architecture establishes an automated, multi-tiered Continuous Integration (CI) and Application Security Testing (AST) pipeline designed to prevent defective, untested, insecure, or poorly formatted code from merging into production branches.

The pipeline runs across two coordinated GitHub Actions workflows with minimal permissions, deterministic concurrency controls, and comprehensive caching.

---

## 2. GitHub Actions Workflow Architecture

### 2.1 Workflow Matrix

```
                      [ Developer Push / Pull Request ]
                                      │
              ┌───────────────────────┴───────────────────────┐
              ▼                                               ▼
  ┌───────────────────────┐                       ┌───────────────────────┐
  │ .github/workflows/    │                       │ .github/workflows/    │
  │        ci.yml         │                       │     security.yml      │
  └───────────┬───────────┘                       └───────────┬───────────┘
              │                                               │
      ┌───────┴───────┐                               ┌───────┴───────┐
      ▼               ▼                               ▼               ▼
[Validate Repo] [Frontend Quality]              [Secret Scan]   [CodeQL SAST]
 (Clean locks)   (ESLint/TSC/Prettier)            (Gitleaks)    (JS/TS Security)
      │               │                               │               │
      ▼               ▼                               ▼               ▼
[Test Matrix]   [Native Android]                [Dependency]    [CycloneDX SBOM]
 (155+ suites)   (Kotlin compile & bundle)        (Audit)        (Supply Chain)
      │               │
      └───────┬───────┘
              ▼
      [Production Gate]
      (Branch Protection)
```

### 2.2 Core Pipeline (`.github/workflows/ci.yml`)

1. **Job 1: `validate-repo` (Repository Validation)**
   - Runs on `ubuntu-latest` with Node 22.
   - Enforces clean `npm ci --ignore-scripts` and validates that `package-lock.json` is perfectly in sync with `package.json`.
   - Fails immediately if any dirty files or uncommitted lockfile changes are detected.

2. **Job 2: `frontend-quality` (Static Analysis & Formatting)**
   - **Prettier:** Enforces code formatting via `npm run format:check` without modifying files during CI.
   - **ESLint:** Runs `@typescript-eslint` powered flat configuration (`eslint.config.mjs`) on `src/` and `tests/`.
   - **TypeScript 5.3:** Executes strict compiler check via `npm run typecheck` (`tsc --noEmit`).

3. **Job 3: `unit-and-integration-tests` (Automated Test Suite)**
   - Executes all 155 unit, feature, and architectural reliability tests across 21 suites via `npm test`.
   - Covers: Turn identity & cancellation (`TurnCoordinator`), Database schema & retention policies (`DatabaseSchema`), Local diagnostics PII sanitization (`LocalDiagnosticsManager`), Versioned bridge contracts (`bridgeContracts`), Resource budgeting & thermal eviction (`ModelLifecycleManager`), and Model SHA-256 integrity (`ModelIntegrityVerifier`).

4. **Job 4: `native-android-quality` (Kotlin & Android Compilation)**
   - Sets up Microsoft JDK 17 (Temurin) and Gradle caching (`~/.gradle/caches`).
   - Validates Gradle wrapper checksum via `gradle/actions/wrapper-validation`.
   - Compiles native Kotlin modules `:expo-voice-service:compileDebugKotlin` and `:expo-agent-tools:compileDebugKotlin`.
   - Generates temporary CI keystore and verifies Android release bundle size via `python3 scripts/audit_android_bundle.py`.

5. **Job 5: `ci-gate` (Release Gate Status Aggregator)**
   - Synthesizes the results of all four preceding jobs.
   - Configured as the single mandatory status check required for branch protection merges into `main`.

---

## 3. Application Security Testing (`.github/workflows/security.yml`)

1. **Secret Scanning (Gitleaks):**
   - Configured with `.gitleaks.toml`.
   - Evaluates all git commits and trees for unencrypted API tokens, private keys, database passwords, and credentials.
   - Employs strict allowlisting for test dummy hashes and mock IDs (`e3b0c442...`, `session-...`, `turn-...`).

2. **Dependency Vulnerability Auditing:**
   - Evaluates direct and transitive NPM dependencies.
   - Blocks on critical vulnerability thresholds (`npm audit --audit-level=critical`).

3. **Static Application Security Testing (CodeQL SAST):**
   - Automated GitHub CodeQL engine scanning JavaScript/TypeScript for injection vulnerabilities, prototype pollution, and insecure deserialization.
   - Uploads SARIF results directly to GitHub Security Center.

4. **Software Bill of Materials (SBOM):**
   - Generates CycloneDX JSON SBOM (`bom.json`) documenting all production packages, licenses, and cryptographically pinned versions.
   - Retained as a CI release artifact for 30 days.

---

## 4. Quality Gates & Failure Policies

| Gate Stage | Evaluated Tool | Failure Condition | Remediation Policy |
| :--- | :--- | :--- | :--- |
| **Lockfile Sync** | `npm ci` / `git diff` | Modified `package-lock.json` | Regenerate lockfile locally and commit. |
| **Formatting** | Prettier | Unformatted `.json`, `.yml`, `.rc` files | Run `npx prettier --write <file>`. |
| **Linting** | ESLint v10 + TS-ESLint | Any error in `src/` or `tests/` | Run `npm run lint:fix` or correct code syntax. |
| **Type Checking** | TypeScript (`tsc`) | Any TS compiler error | Fix type contract violations before merging. |
| **Unit Tests** | Node `--test` + Vitest | Any failing test (0 allowed) | Fix code or update test expectation with architectural justification. |
| **Native Kotlin** | Gradle 9.4 + Kotlin 2.2 | Kotlin compiler error in native modules | Correct Kotlin classes in `modules/*/android`. |
| **Secrets** | Gitleaks v2 | Detected uncommitted credentials | Invalidate credential, rewrite history if necessary. |
| **Dependencies** | Dependency Review | Critical vulnerability introduced | Patch or replace affected library. |

---

## 5. Local Developer Execution Runbook

Developers should validate all quality gates locally prior to pushing or opening a Pull Request:

```bash
# 1. Run all static quality gates, typechecks, and tests
npm run test:all

# 2. Run only linting and automatic fixes
npm run lint
npm run lint:fix

# 3. Run Prettier format check
npm run format:check

# 4. Run TypeScript compilation check
npm run typecheck

# 5. Compile native Android Kotlin modules locally
cd android
./gradlew :expo-voice-service:compileDebugKotlin :expo-agent-tools:compileDebugKotlin
cd ..
```

---

## 6. GitHub Repository Settings & Branch Protection

To enforce these quality gates on the repository:

1. Navigate to **Settings $\rightarrow$ Branches $\rightarrow$ Branch protection rules** on GitHub.
2. Add rule for `main` (and `chatbot` if protected):
   - Check **Require a pull request before merging**.
   - Check **Require status checks to pass before merging**:
     - Search and select: `Production Release Gate` (from `ci.yml`).
     - Search and select: `Secret Scanning (Gitleaks)` (from `security.yml`).
   - Check **Require branches to be up to date before merging**.
   - Check **Do not allow bypassing the above settings**.
