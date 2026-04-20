import argparse
import json
from pathlib import Path

import pandas as pd
import tensorflow as tf
from sklearn.metrics import f1_score, precision_recall_curve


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


def build_dataset(df: pd.DataFrame, image_size: int, batch_size: int, training: bool):
    ds = tf.data.Dataset.from_tensor_slices(
        (
            df["before_path"].astype(str).values,
            df["after_path"].astype(str).values,
            df["cleanup_success"].astype("float32").values,
        )
    )

    if training:
        ds = ds.shuffle(buffer_size=max(len(df), 1), seed=42, reshuffle_each_iteration=True)

    ds = ds.map(lambda b, a, y: _load_pair(b, a, y, image_size), num_parallel_calls=AUTOTUNE)
    ds = ds.batch(batch_size).prefetch(AUTOTUNE)
    return ds


def build_model(image_size: int, learning_rate: float, use_imagenet: bool):
    before_input = tf.keras.Input(shape=(image_size, image_size, 3), name="before_input")
    after_input = tf.keras.Input(shape=(image_size, image_size, 3), name="after_input")

    weights = "imagenet" if use_imagenet else None
    try:
        backbone = tf.keras.applications.MobileNetV2(
            include_top=False,
            pooling="avg",
            input_shape=(image_size, image_size, 3),
            weights=weights,
        )
    except Exception:
        backbone = tf.keras.applications.MobileNetV2(
            include_top=False,
            pooling="avg",
            input_shape=(image_size, image_size, 3),
            weights=None,
        )

    before_feat = backbone(before_input)
    after_feat = backbone(after_input)

    abs_diff = tf.keras.layers.Lambda(lambda x: tf.abs(x[0] - x[1]))([before_feat, after_feat])
    merged = tf.keras.layers.Concatenate()([before_feat, after_feat, abs_diff])
    x = tf.keras.layers.Dense(256, activation="relu")(merged)
    x = tf.keras.layers.Dropout(0.3)(x)
    x = tf.keras.layers.Dense(64, activation="relu")(x)
    output = tf.keras.layers.Dense(1, activation="sigmoid", name="cleanup_prob")(x)

    model = tf.keras.Model(inputs=[before_input, after_input], outputs=output)
    model.compile(
        optimizer=tf.keras.optimizers.Adam(learning_rate=learning_rate),
        loss="binary_crossentropy",
        metrics=[
            tf.keras.metrics.BinaryAccuracy(name="accuracy"),
            tf.keras.metrics.Precision(name="precision"),
            tf.keras.metrics.Recall(name="recall"),
            tf.keras.metrics.AUC(name="auc"),
        ],
    )
    return model


def best_f1_threshold(y_true, y_prob):
    p, r, t = precision_recall_curve(y_true, y_prob)
    if len(t) == 0:
        return 0.5, 0.0
    f1_scores = (2 * p[:-1] * r[:-1]) / (p[:-1] + r[:-1] + 1e-9)
    idx = int(f1_scores.argmax())
    return float(t[idx]), float(f1_scores[idx])


def main(index_csv: str, epochs: int, batch_size: int, image_size: int, learning_rate: float, use_imagenet: bool) -> None:
    df = pd.read_csv(index_csv)
    required = {"before_path", "after_path", "cleanup_success", "split"}
    missing = required - set(df.columns)
    if missing:
        raise ValueError(f"Index CSV missing columns: {sorted(missing)}")

    train_df = df[df["split"] == "train"].copy()
    val_df = df[df["split"] == "val"].copy()
    test_df = df[df["split"] == "test"].copy()

    if train_df.empty or val_df.empty:
        raise ValueError("Both train and val splits must contain samples")

    print("Training dual-image cleanup model")
    print(f"Train: {len(train_df)}, Val: {len(val_df)}, Test: {len(test_df)}")
    print(f"Epochs: {epochs}, Batch size: {batch_size}, Image size: {image_size}")

    train_ds = build_dataset(train_df, image_size, batch_size, training=True)
    val_ds = build_dataset(val_df, image_size, batch_size, training=False)
    test_ds = build_dataset(test_df, image_size, batch_size, training=False) if not test_df.empty else None

    model = build_model(image_size, learning_rate, use_imagenet)

    artifacts_dir = Path("artifacts")
    artifacts_dir.mkdir(parents=True, exist_ok=True)
    checkpoint_path = artifacts_dir / "cleanup_pair_classifier.keras"

    callbacks = [
        tf.keras.callbacks.EarlyStopping(monitor="val_loss", patience=3, restore_best_weights=True),
        tf.keras.callbacks.ReduceLROnPlateau(monitor="val_loss", factor=0.5, patience=2, min_lr=1e-6),
        tf.keras.callbacks.ModelCheckpoint(filepath=str(checkpoint_path), monitor="val_auc", mode="max", save_best_only=True),
    ]

    history = model.fit(train_ds, validation_data=val_ds, epochs=epochs, callbacks=callbacks)

    val_probs = model.predict(val_ds, verbose=0).reshape(-1)
    val_true = val_df["cleanup_success"].astype(int).values
    best_threshold, best_val_f1 = best_f1_threshold(val_true, val_probs)

    metrics = {
        "best_threshold": best_threshold,
        "best_val_f1": best_val_f1,
        "history": {k: [float(v) for v in vals] for k, vals in history.history.items()},
    }

    if test_ds is not None and len(test_df) > 0:
        test_probs = model.predict(test_ds, verbose=0).reshape(-1)
        test_true = test_df["cleanup_success"].astype(int).values
        test_pred = (test_probs >= best_threshold).astype(int)
        metrics["test_f1"] = float(f1_score(test_true, test_pred))

    metadata_path = artifacts_dir / "cleanup_pair_classifier.metadata.json"
    metadata_path.write_text(json.dumps(metrics, indent=2), encoding="utf-8")

    print(f"Saved model: {checkpoint_path}")
    print(f"Saved metadata: {metadata_path}")
    print(f"Best threshold (val): {best_threshold:.4f}, F1: {best_val_f1:.4f}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--index", required=True, help="Processed dataset index CSV")
    parser.add_argument("--epochs", type=int, default=8)
    parser.add_argument("--batch-size", type=int, default=16)
    parser.add_argument("--image-size", type=int, default=224)
    parser.add_argument("--learning-rate", type=float, default=3e-4)
    parser.add_argument("--no-imagenet", action="store_true", help="Disable ImageNet pretrained weights")
    args = parser.parse_args()

    main(args.index, args.epochs, args.batch_size, args.image_size, args.learning_rate, not args.no_imagenet)
