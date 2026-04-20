import argparse
import json
from pathlib import Path

import pandas as pd
import tensorflow as tf
from sklearn.metrics import accuracy_score, precision_score, recall_score, f1_score, roc_auc_score, confusion_matrix


AUTOTUNE = tf.data.AUTOTUNE


def _load_pair(before_path: tf.Tensor, after_path: tf.Tensor, label: tf.Tensor, image_size: int):
    before = tf.io.read_file(before_path)
    after = tf.io.read_file(after_path)
    before = tf.image.decode_image(before, channels=3, expand_animations=False)
    after = tf.image.decode_image(after, channels=3, expand_animations=False)
    before = tf.image.resize(before, [image_size, image_size])
    after = tf.image.resize(after, [image_size, image_size])
    before = tf.cast(before, tf.float32) / 255.0
    after = tf.cast(after, tf.float32) / 255.0
    return {"before_input": before, "after_input": after}, tf.cast(label, tf.float32)


def build_dataset(df: pd.DataFrame, image_size: int, batch_size: int):
    ds = tf.data.Dataset.from_tensor_slices(
        (
            df["before_path"].astype(str).values,
            df["after_path"].astype(str).values,
            df["cleanup_success"].astype("float32").values,
        )
    )
    ds = ds.map(lambda b, a, y: _load_pair(b, a, y, image_size), num_parallel_calls=AUTOTUNE)
    ds = ds.batch(batch_size).prefetch(AUTOTUNE)
    return ds


def main(index_csv: str, checkpoint: str, threshold: float, image_size: int, batch_size: int) -> None:
    df = pd.read_csv(index_csv)
    if "split" not in df.columns or "cleanup_success" not in df.columns or "before_path" not in df.columns or "after_path" not in df.columns:
        raise ValueError("Index CSV must include split and cleanup_success")

    ckpt = Path(checkpoint)
    if not ckpt.exists():
        raise FileNotFoundError(f"Checkpoint not found: {checkpoint}")

    test_df = df[df["split"] == "test"].copy()
    if test_df.empty:
        raise ValueError("No test split samples found in index CSV")

    ds = build_dataset(test_df, image_size=image_size, batch_size=batch_size)
    model = tf.keras.models.load_model(str(ckpt), compile=False)

    probs = model.predict(ds, verbose=0).reshape(-1)
    y_true = test_df["cleanup_success"].astype(int).values
    y_pred = (probs >= threshold).astype(int)

    metrics = {
        "accuracy": float(accuracy_score(y_true, y_pred)),
        "precision": float(precision_score(y_true, y_pred, zero_division=0)),
        "recall": float(recall_score(y_true, y_pred, zero_division=0)),
        "f1": float(f1_score(y_true, y_pred, zero_division=0)),
        "roc_auc": float(roc_auc_score(y_true, probs)) if len(set(y_true.tolist())) > 1 else None,
        "threshold": float(threshold),
        "confusion_matrix": confusion_matrix(y_true, y_pred).tolist(),
        "samples": int(len(test_df)),
    }

    report_path = ckpt.parent / "evaluation.json"
    report_path.write_text(json.dumps(metrics, indent=2), encoding="utf-8")

    print("Evaluation complete")
    print(f"Test samples: {len(test_df)}")
    print(f"Checkpoint: {checkpoint}")
    print(json.dumps(metrics, indent=2))
    print(f"Saved report: {report_path}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--index", required=True, help="Processed dataset index CSV")
    parser.add_argument("--checkpoint", required=True, help="Model checkpoint path")
    parser.add_argument("--threshold", type=float, default=0.5)
    parser.add_argument("--image-size", type=int, default=224)
    parser.add_argument("--batch-size", type=int, default=16)
    args = parser.parse_args()

    main(args.index, args.checkpoint, args.threshold, args.image_size, args.batch_size)
