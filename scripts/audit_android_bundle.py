#!/usr/bin/env python3
import argparse
import json
import sys
import zipfile
from pathlib import Path


def category_for(name):
    if name.lower().endswith(".gguf"):
        return "models"
    if name.startswith("base/lib/"):
        return "nativeLibraries"
    if name.startswith("base/dex/"):
        return "dex"
    if "/components/" in name.lower() or "/optional/" in name.lower():
        return "optionalComponents"
    if name.startswith("base/assets/"):
        return "assets"
    if name.startswith("base/res/") or name in {
        "base/resources.pb",
        "base/manifest/AndroidManifest.xml",
    }:
        return "resources"
    return "other"


def measure_bundle(bundle_path):
    measurements = {
        category: {"compressedBytes": 0, "uncompressedBytes": 0, "files": 0}
        for category in (
            "nativeLibraries",
            "resources",
            "dex",
            "assets",
            "models",
            "optionalComponents",
            "other",
        )
    }

    with zipfile.ZipFile(bundle_path) as bundle:
        for entry in bundle.infolist():
            if entry.is_dir():
                continue
            category = category_for(entry.filename)
            measurements[category]["compressedBytes"] += entry.compress_size
            measurements[category]["uncompressedBytes"] += entry.file_size
            measurements[category]["files"] += 1
            measurements[category].setdefault("fileNames", []).append(entry.filename)

    return {
        "bundleBytes": Path(bundle_path).stat().st_size,
        "categories": measurements,
    }


def main():
    parser = argparse.ArgumentParser(description="Audit Android App Bundle size and contents.")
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
        help="Path to baseline size configuration",
    )
    args = parser.parse_args()

    if not args.bundle.is_file():
        print(f"Notice: Android bundle not found at '{args.bundle}'. Skipping bundle size audit.")
        return 0
    if not args.baseline.is_file():
        parser.error(f"Baseline does not exist: {args.baseline}")

    report = measure_bundle(args.bundle)
    baseline = json.loads(args.baseline.read_text(encoding="utf-8"))
    failures = []

    print(f"Android App Bundle: {report['bundleBytes']:,} bytes")
    print(f"Measured baseline:  {baseline['bundleBytes']:,} bytes")
    budget_percent = baseline["maxGrowthPercent"]
    max_bundle_bytes = int(baseline["bundleBytes"] * (1 + budget_percent / 100))
    if report["bundleBytes"] > max_bundle_bytes:
        failures.append(
            f"Bundle size exceeds baseline growth budget ({budget_percent}%): "
            f"{report['bundleBytes']:,} > {max_bundle_bytes:,} bytes"
        )

    for category, current in report["categories"].items():
        previous = baseline["categories"].get(category, {})
        current_size = current["compressedBytes"]
        previous_size = previous.get("compressedBytes", 0)
        category_budget = baseline["categoryMaxGrowthPercent"].get(category, budget_percent)
        allowed_size = int(previous_size * (1 + category_budget / 100))
        if category in ("nativeLibraries", "optionalComponents"):
            approved_files = set(previous.get("fileNames", []))
            new_files = sorted(set(current.get("fileNames", [])) - approved_files)
            if new_files:
                failures.append(
                    f"{category} contains files absent from the approved baseline: "
                    + ", ".join(new_files)
                )
        if category == "models" and current["files"] > 0:
            failures.append(
                f"Release bundle must not package downloadable GGUF models "
                f"({current['files']} model file(s), {current_size:,} compressed bytes)"
            )
        elif previous_size == 0 and current_size > 0:
            failures.append(
                f"{category} has no approved baseline: "
                f"{current_size:,} compressed bytes across {current['files']} files"
            )
        elif previous_size and current_size > allowed_size:
            failures.append(
                f"{category} exceeds its {category_budget}% growth budget: "
                f"{current_size:,} > {allowed_size:,} compressed bytes"
            )
        print(
            f"{category:20} {current_size:>12,} compressed / "
            f"{current['uncompressedBytes']:>12,} uncompressed ({current['files']} files)"
        )

    print(json.dumps(report, indent=2))
    if failures:
        for failure in failures:
            print(f"ERROR: {failure}", file=sys.stderr)
        return 1
    print("Android bundle size audit passed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
