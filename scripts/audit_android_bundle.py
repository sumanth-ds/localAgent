#!/usr/bin/env python3
"""
Modular Android App Bundle (AAB) Size & Security Auditor
Validates bundle artifact sizes, category growth against baselines, and native library allowlists.
"""

from __future__ import annotations

import argparse
import json
import sys
import zipfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Set


class BundleCategory:
    """Canonical categories for bundle components."""
    NATIVE_LIBRARIES = "nativeLibraries"
    RESOURCES = "resources"
    DEX = "dex"
    ASSETS = "assets"
    MODELS = "models"
    OPTIONAL_COMPONENTS = "optionalComponents"
    OTHER = "other"

    ALL = (
        NATIVE_LIBRARIES,
        RESOURCES,
        DEX,
        ASSETS,
        MODELS,
        OPTIONAL_COMPONENTS,
        OTHER,
    )


class BundleClassifier:
    """Classifies zip entries in the bundle into standardized audit categories."""

    @staticmethod
    def classify(name: str) -> str:
        name_lower = name.lower()
        if name_lower.endswith(".gguf"):
            return BundleCategory.MODELS
        if name.startswith("base/lib/"):
            return BundleCategory.NATIVE_LIBRARIES
        if name.startswith("base/dex/"):
            return BundleCategory.DEX
        if "/components/" in name_lower or "/optional/" in name_lower:
            return BundleCategory.OPTIONAL_COMPONENTS
        if name.startswith("base/assets/"):
            return BundleCategory.ASSETS
        if name.startswith("base/res/") or name in {
            "base/resources.pb",
            "base/manifest/AndroidManifest.xml",
        }:
            return BundleCategory.RESOURCES
        return BundleCategory.OTHER


class AllowlistValidator:
    """
    Validates files against an approved baseline allowlist.
    Supports both exact path matching and basename matching (to support multi-ABI allowlists).
    """

    @staticmethod
    def find_unapproved_files(
        current_files: List[str], approved_files: List[str]
    ) -> List[str]:
        if not approved_files:
            return sorted(current_files)

        approved_exact: Set[str] = set(approved_files)
        approved_basenames: Set[str] = {Path(p).name for p in approved_files}

        unapproved = []
        for file_path in current_files:
            leaf_name = Path(file_path).name
            if file_path not in approved_exact and leaf_name not in approved_basenames:
                unapproved.append(file_path)

        return sorted(unapproved)


@dataclass
class CategoryMetrics:
    """Metrics recorded for an individual bundle category."""
    compressedBytes: int = 0
    uncompressedBytes: int = 0
    files: int = 0
    fileNames: List[str] = field(default_factory=list)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "compressedBytes": self.compressedBytes,
            "uncompressedBytes": self.uncompressedBytes,
            "files": self.files,
            "fileNames": self.fileNames,
        }


class BundleMeasurer:
    """Inspects and measures an Android App Bundle archive."""

    def __init__(self, classifier: type[BundleClassifier] = BundleClassifier):
        self.classifier = classifier

    def measure(self, bundle_path: Path) -> Dict[str, Any]:
        measurements: Dict[str, CategoryMetrics] = {
            cat: CategoryMetrics() for cat in BundleCategory.ALL
        }

        with zipfile.ZipFile(bundle_path) as bundle:
            for entry in bundle.infolist():
                if entry.is_dir():
                    continue
                category = self.classifier.classify(entry.filename)
                metrics = measurements[category]
                metrics.compressedBytes += entry.compress_size
                metrics.uncompressedBytes += entry.file_size
                metrics.files += 1
                metrics.fileNames.append(entry.filename)

        return {
            "bundleBytes": bundle_path.stat().st_size,
            "categories": {cat: m.to_dict() for cat, m in measurements.items()},
        }


class BundleAuditor:
    """Audits bundle metrics against an approved baseline configuration."""

    def __init__(self, baseline_config: Dict[str, Any]):
        self.baseline = baseline_config
        self.default_growth_budget = float(self.baseline.get("maxGrowthPercent", 15))
        self.category_budgets: Dict[str, float] = self.baseline.get(
            "categoryMaxGrowthPercent", {}
        )
        self.baseline_categories: Dict[str, Any] = self.baseline.get("categories", {})

    def evaluate(self, report: Dict[str, Any]) -> List[str]:
        failures: List[str] = []
        current_bundle_bytes = report["bundleBytes"]
        baseline_bundle_bytes = self.baseline.get("bundleBytes", 0)

        # 1. Total bundle size check
        if baseline_bundle_bytes > 0:
            max_allowed = int(baseline_bundle_bytes * (1 + self.default_growth_budget / 100))
            if current_bundle_bytes > max_allowed:
                failures.append(
                    f"Bundle size exceeds baseline growth budget ({self.default_growth_budget:.1f}%): "
                    f"{current_bundle_bytes:,} > {max_allowed:,} bytes"
                )

        # 2. Category-level evaluations
        for category, current in report.get("categories", {}).items():
            prev = self.baseline_categories.get(category, {})
            current_compressed = current.get("compressedBytes", 0)
            previous_compressed = prev.get("compressedBytes", 0)
            budget_percent = float(
                self.category_budgets.get(category, self.default_growth_budget)
            )
            allowed_size = int(previous_compressed * (1 + budget_percent / 100))

            # 2a. Allowlist enforcement for native libraries & optional components
            if category in (BundleCategory.NATIVE_LIBRARIES, BundleCategory.OPTIONAL_COMPONENTS):
                approved_files = prev.get("fileNames", [])
                unapproved = AllowlistValidator.find_unapproved_files(
                    current.get("fileNames", []), approved_files
                )
                if unapproved:
                    failures.append(
                        f"{category} contains files absent from the approved baseline: "
                        + ", ".join(unapproved)
                    )

            # 2b. Zero-tolerance for bundled GGUF models in release artifacts
            if category == BundleCategory.MODELS and current.get("files", 0) > 0:
                failures.append(
                    f"Release bundle must not package downloadable GGUF models "
                    f"({current['files']} model file(s), {current_compressed:,} compressed bytes)"
                )
            elif previous_compressed == 0 and current_compressed > 0:
                failures.append(
                    f"{category} has no approved baseline: "
                    f"{current_compressed:,} compressed bytes across {current.get('files', 0)} files"
                )
            elif previous_compressed > 0 and current_compressed > allowed_size:
                failures.append(
                    f"{category} exceeds its {budget_percent:.1f}% growth budget: "
                    f"{current_compressed:,} > {allowed_size:,} compressed bytes "
                    f"(allowed baseline: {previous_compressed:,} + {budget_percent}%)"
                )

        return failures


def print_audit_summary(
    report: Dict[str, Any], baseline: Dict[str, Any], failures: List[str]
) -> None:
    """Prints a clear, formatted comparison table of bundle categories."""
    bundle_bytes = report["bundleBytes"]
    baseline_bytes = baseline.get("bundleBytes", 0)
    print(f"Android App Bundle: {bundle_bytes:,} bytes")
    print(f"Measured baseline:  {baseline_bytes:,} bytes")
    print("-" * 75)
    print(f"{'Category':<22} {'Current Compressed':>20} {'Files':>8} {'Status':>12}")
    print("-" * 75)

    category_budgets = baseline.get("categoryMaxGrowthPercent", {})
    default_growth = baseline.get("maxGrowthPercent", 15)
    base_cats = baseline.get("categories", {})

    for cat in BundleCategory.ALL:
        curr = report["categories"].get(cat, {})
        c_bytes = curr.get("compressedBytes", 0)
        c_files = curr.get("files", 0)
        p_bytes = base_cats.get(cat, {}).get("compressedBytes", 0)
        budget = category_budgets.get(cat, default_growth)
        allowed = int(p_bytes * (1 + budget / 100))

        status = "OK"
        if cat == BundleCategory.MODELS and c_files > 0:
            status = "BLOCKED"
        elif p_bytes > 0 and c_bytes > allowed:
            status = "OVER_BUDGET"
        elif p_bytes == 0 and c_bytes > 0:
            status = "NEW"

        print(f"{cat:<22} {c_bytes:>18,} B {c_files:>8} {status:>12}")
    print("-" * 75)


def parse_arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Modular Android App Bundle size and security auditor."
    )
    parser.add_argument(
        "bundle",
        type=Path,
        nargs="?",
        default=Path("android/app/build/outputs/bundle/release/app-release.aab"),
        help="Path to Android App Bundle (.aab)",
    )
    parser.add_argument(
        "--baseline",
        type=Path,
        default=Path("android/size-baseline.json"),
        help="Path to baseline size configuration JSON",
    )
    parser.add_argument(
        "--dump-json",
        action="store_true",
        help="Output raw measurement JSON to stdout",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_arguments()

    if not args.bundle.is_file():
        print(
            f"Notice: Android bundle not found at '{args.bundle}'. "
            "Skipping bundle size audit."
        )
        return 0

    if not args.baseline.is_file():
        sys.stderr.write(f"Baseline file does not exist: {args.baseline}\n")
        return 1

    try:
        baseline_data = json.loads(args.baseline.read_text(encoding="utf-8"))
    except Exception as exc:
        sys.stderr.write(f"Failed to parse baseline file '{args.baseline}': {exc}\n")
        return 1

    measurer = BundleMeasurer()
    report = measurer.measure(args.bundle)

    auditor = BundleAuditor(baseline_data)
    failures = auditor.evaluate(report)

    if args.dump_json:
        print(json.dumps(report, indent=2))

    print_audit_summary(report, baseline_data, failures)

    if failures:
        print("\nAUDIT COMPLIANCE FAILURES DETECTED:", file=sys.stderr)
        for failure in failures:
            print(f"  [ERROR] {failure}", file=sys.stderr)
        return 1

    print("\nAndroid bundle size and allowlist audit passed successfully.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
