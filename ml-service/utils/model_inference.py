import os
from pathlib import Path

import cv2
import numpy as np

try:
    import tensorflow as tf
except Exception:
    tf = None


def _to_rgb_resized(img_bgr: np.ndarray, image_size: int = 224) -> np.ndarray:
    resized = cv2.resize(img_bgr, (image_size, image_size), interpolation=cv2.INTER_AREA)
    rgb = cv2.cvtColor(resized, cv2.COLOR_BGR2RGB)
    return rgb.astype(np.float32) / 255.0


def load_cleanup_model(model_path: str):
    if tf is None:
        return None
    p = Path(model_path)
    if not p.exists():
        return None
    return tf.keras.models.load_model(str(p), compile=False)


def predict_cleanup_probability(model, before_img_bgr: np.ndarray, after_img_bgr: np.ndarray, image_size: int = 224) -> float:
    if model is None:
        return 0.0

    before = _to_rgb_resized(before_img_bgr, image_size=image_size)
    after = _to_rgb_resized(after_img_bgr, image_size=image_size)

    before = np.expand_dims(before, axis=0)
    after = np.expand_dims(after, axis=0)

    pred = model.predict({"before_input": before, "after_input": after}, verbose=0)
    return float(np.clip(pred.reshape(-1)[0], 0.0, 1.0))


def describe_loaded_model(model_path: str, model_loaded: bool) -> str:
    if not model_loaded:
        return "opencv-heuristic"
    return f"hybrid-opencv+tf:{os.path.basename(model_path)}"
