# Architecture Decision Records (ADRs)

**Suite Document ID:** DOC-ADR-000  
**Status:** Living Directory / Approved  
**Standards Reference:** `.agents/skills/software-engineering-standards/references/11_git_and_documentation_standards.md`  
**Classification:** Core System Architecture

---

## Overview

This directory contains Architecture Decision Records (ADRs) documenting critical design choices, architectural trade-offs, and platform constraints for the Local-First Private AI Voice Assistant for Android.

Each ADR adheres to the standard format:

1. **Title & Date**: Context of decision.
2. **Status**: Proposed / Accepted / Deprecated / Superseded.
3. **Context & Problem Statement**: Why a decision was required.
4. **Decision Drivers**: Latency, offline requirement, memory constraint, licensing.
5. **Considered Options**: Alternative architectures evaluated.
6. **Decision Outcome**: Selected option with technical justification.
7. **Consequences**: Positive, negative, and neutral trade-offs.

---

## ADR Catalog

| ADR ID                                                              | Decision Title                                                       |    Status    |    Date    | Affected Subsystem           |
| :------------------------------------------------------------------ | :------------------------------------------------------------------- | :----------: | :--------: | :--------------------------- |
| [ADR-001](./ADR-001_sherpa_onnx_stt_engine.md)                      | Next-gen Kaldi Sherpa-ONNX Streaming Zipformer over Whisper.cpp      | **Accepted** | 2026-11-16 | Speech-to-Text (STT)         |
| [ADR-002](./ADR-002_embedded_relational_storage_with_wal.md)        | Embedded Relational Storage Engine with Write-Ahead Logging (WAL)    | **Accepted** | 2026-11-17 | Storage & Persistence        |
| [ADR-003](./ADR-003_expo_development_builds_over_expo_go.md)        | Expo Development Build (`expo-dev-client`) as Mandatory Target       | **Accepted** | 2026-11-16 | Native Build Toolchain       |
| [ADR-004](./ADR-004_deterministic_routing_and_hitl_action_cards.md) | Deterministic Intent Routing & Human-in-the-Loop Confirmation        | **Accepted** | 2026-11-17 | Agent Orchestration & Safety |
| [ADR-005](./ADR-005_dynamic_on_demand_model_distribution.md)        | On-Demand Model Weight Downloads with Sandboxed SHA-256 Verification | **Accepted** | 2026-11-16 | AI Model Lifecycle           |
