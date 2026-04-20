# DISHA ML Training Scaffold

This folder contains starter scripts to move from heuristic CV rules to a trained ML workflow.

## Folder layout expected
- `data/raw/` : raw before/after image files
- `data/annotations/pairs.csv` : pair labels with columns:
  - `before_path,after_path,same_location,cleanup_success`
- `data/processed/index.csv` : normalized paths and train/val/test split
- `artifacts/` : model checkpoints and metadata

## Quick start
1. Create dataset index
   - `python training/prepare_dataset.py --input data/annotations/pairs.csv --output data/processed/index.csv --base-dir .`
2. Train real dual-image model
   - `python training/train_baseline.py --index data/processed/index.csv --epochs 8 --batch-size 16 --image-size 224`
3. Evaluate
   - `python training/evaluate.py --index data/processed/index.csv --checkpoint artifacts/cleanup_pair_classifier.keras --threshold 0.5`
4. Copy model for live inference
   - `mkdir models`
   - `copy artifacts\cleanup_pair_classifier.keras models\cleanup_pair_classifier.keras`

## Notes
- This pipeline trains on paired images (`before`, `after`) and predicts `cleanup_success`.
- It uses a shared MobileNetV2 backbone with dual inputs.
- Trained metadata is written to `artifacts/cleanup_pair_classifier.metadata.json`.
- The running ML service loads `ml-service/.env` explicitly, so change thresholds there if you need deployment tuning.
