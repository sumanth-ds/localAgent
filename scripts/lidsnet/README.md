# LIDSNet Intent Classifier Training & Export

Offline training pipeline for the Tier 1.5 LIDSNet semantic intent classifier.

## 1. Export the Canonical Intent Taxonomy

```bash
node scripts/lidsnet/export_taxonomy.mjs
```

This generates `scripts/lidsnet/intent_dataset.json` directly from `src/engine/agent/IntentTaxonomy.ts`.

## 2. Train Two-Phase Siamese Model & Export ONNX

Requires Python 3.10+ and PyTorch (`pip install torch onnx onnxscript`).

```bash
python scripts/lidsnet/train_lidsnet.py
```

Outputs in `scripts/lidsnet/artifacts/`:
- `lidsnet_intent.onnx`
- `lidsnet_manifest.json` (SHA-256 hash, parameter count, `wordVocab`, `charVocab`, `labels`)
