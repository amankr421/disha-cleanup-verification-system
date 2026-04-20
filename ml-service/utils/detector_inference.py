from pathlib import Path
from tempfile import gettempdir
import zipfile
import shutil
import hashlib

import cv2
import numpy as np

try:
    import torch
except Exception:
    torch = None

try:
    from ultralytics import YOLO
except Exception:
    YOLO = None


LAST_DETECTOR_ERROR = "not-initialized"
LAST_DETECTOR_BACKEND = "none"


def _resolve_model_path(model_path: str) -> Path:
    p = Path(model_path)
    if p.exists():
        # If the root is a folder containing an extracted torch package under "best",
        # point directly to it.
        nested_best = p / "best"
        if nested_best.exists() and nested_best.is_dir():
            return nested_best
        return p

    # Common extracted-package layout used in this repository.
    alt = p / "best"
    if alt.exists():
        return alt
    return p


def _is_torch_package_dir(p: Path) -> bool:
    if not p.is_dir():
        return False
    required = ["data.pkl", "version", "byteorder"]
    return all((p / name).exists() for name in required)


def _archive_torch_package_dir(p: Path) -> Path:
    """Create a temporary .pt archive from extracted torch package directory."""
    digest = hashlib.md5(str(p).encode("utf-8")).hexdigest()
    out = Path(gettempdir()) / f"disha_detector_{digest}.pt"
    if out.exists():
        return out

    tmp = out.with_suffix(".tmp")
    if tmp.exists():
        tmp.unlink()

    with zipfile.ZipFile(tmp, "w", compression=zipfile.ZIP_STORED) as zf:
        for child in p.rglob("*"):
            if child.is_file():
                rel = child.relative_to(p).as_posix()
                zf.write(child, rel)

    shutil.move(str(tmp), str(out))
    return out


def _load_with_torch(path: Path, device: str):
    model = None

    # Try TorchScript first.
    try:
        model = torch.jit.load(str(path), map_location=device)
    except Exception:
        model = None

    if model is None:
        # Fallback to regular torch serialization.
        try:
            model = torch.load(str(path), map_location=device, weights_only=False)
        except TypeError:
            model = torch.load(str(path), map_location=device)
        except Exception:
            model = None

    return model


def load_object_detector(model_path: str, device: str = "cpu"):
    global LAST_DETECTOR_ERROR, LAST_DETECTOR_BACKEND

    p = _resolve_model_path(model_path)
    if not p.exists():
        LAST_DETECTOR_BACKEND = "none"
        LAST_DETECTOR_ERROR = f"model-path-not-found:{p}"
        return None

    # First, try Ultralytics directly when available.
    if YOLO is not None:
        try:
            model = YOLO(str(p))
            LAST_DETECTOR_BACKEND = "ultralytics"
            LAST_DETECTOR_ERROR = "ok"
            return model
        except Exception as e:
            LAST_DETECTOR_BACKEND = "ultralytics"
            LAST_DETECTOR_ERROR = f"ultralytics-load-failed:{type(e).__name__}:{e}"
            pass

    if torch is None:
        LAST_DETECTOR_BACKEND = "torch"
        LAST_DETECTOR_ERROR = "torch-not-installed"
        return None

    model = None

    if _is_torch_package_dir(p):
        try:
            archived = _archive_torch_package_dir(p)
            model = _load_with_torch(archived, device)
        except Exception as e:
            LAST_DETECTOR_BACKEND = "torch"
            LAST_DETECTOR_ERROR = f"torch-package-load-failed:{type(e).__name__}:{e}"
            model = None
    else:
        model = _load_with_torch(p, device)

    if model is None:
        if LAST_DETECTOR_BACKEND == "none":
            LAST_DETECTOR_BACKEND = "torch"
            LAST_DETECTOR_ERROR = "torch-load-returned-none"
    else:
        LAST_DETECTOR_BACKEND = "torch"
        LAST_DETECTOR_ERROR = "ok"

    if model is not None and hasattr(model, "eval"):
        model.eval()

    return model


def _count_from_ultralytics_result(result, confidence: float) -> int | None:
    boxes = getattr(result, "boxes", None)
    if boxes is None:
        return 0

    conf = getattr(boxes, "conf", None)
    if conf is None:
        try:
            return int(len(boxes))
        except Exception:
            return 0

    try:
        return int((conf.detach().cpu().numpy() >= confidence).sum())
    except Exception:
        return None


def _count_from_torchvision_output(output, confidence: float) -> int | None:
    if isinstance(output, dict):
        scores = output.get("scores")
        boxes = output.get("boxes")
    elif isinstance(output, (list, tuple)) and len(output) > 0 and isinstance(output[0], dict):
        scores = output[0].get("scores")
        boxes = output[0].get("boxes")
    else:
        return None

    if boxes is None:
        return 0
    if scores is None:
        try:
            return int(boxes.shape[0])
        except Exception:
            return 0

    try:
        return int((scores.detach().cpu().numpy() >= confidence).sum())
    except Exception:
        return None


def _count_from_raw_tensor(output, confidence: float) -> int | None:
    if not isinstance(output, np.ndarray):
        return None
    if output.ndim != 2:
        return None
    if output.shape[0] == 0:
        return 0

    # Common detector output layout: [x1, y1, x2, y2, conf, cls]
    if output.shape[1] >= 5:
        return int((output[:, 4] >= confidence).sum())

    # If confidence column is absent, count all rows as detections.
    return int(output.shape[0])


def count_detections(model, img_bgr: np.ndarray, confidence: float = 0.25, image_size: int = 640) -> int | None:
    if model is None:
        return None

    # Path A: Ultralytics-style model with predict().
    if hasattr(model, "predict"):
        try:
            result = model.predict(
                source=cv2.cvtColor(img_bgr, cv2.COLOR_BGR2RGB),
                conf=confidence,
                imgsz=image_size,
                verbose=False,
            )
            if isinstance(result, (list, tuple)) and len(result) > 0:
                n = _count_from_ultralytics_result(result[0], confidence)
                if n is not None:
                    return n
        except Exception:
            pass

    if torch is None:
        return None

    # Path B: Generic torch callable model.
    try:
        resized = cv2.resize(img_bgr, (image_size, image_size), interpolation=cv2.INTER_AREA)
        rgb = cv2.cvtColor(resized, cv2.COLOR_BGR2RGB).astype(np.float32) / 255.0
        tensor = torch.from_numpy(np.transpose(rgb, (2, 0, 1))).unsqueeze(0)

        with torch.no_grad():
            output = model(tensor)

        n = _count_from_torchvision_output(output, confidence)
        if n is not None:
            return n

        if hasattr(output, "detach"):
            arr = output.detach().cpu().numpy()
            n = _count_from_raw_tensor(arr, confidence)
            if n is not None:
                return n
    except Exception:
        return None

    return None


def compute_cleanup_percent(detections_before: int, detections_after: int) -> float:
    if detections_before <= 0:
        return 100.0
    return ((detections_before - detections_after) / max(float(detections_before), 1.0)) * 100.0


def cleanup_percent_to_score(cleanup_percent: float) -> float:
    # Map cleanup percent to [0, 1] score for fusion.
    return float(np.clip(cleanup_percent / 100.0, 0.0, 1.0))


def describe_detector(model_path: str, detector_loaded: bool) -> str:
    if not detector_loaded:
        return "disabled-or-unavailable"
    return f"torch-detector:{Path(model_path).name}"


def detector_debug_info() -> dict:
    return {
        "backend": LAST_DETECTOR_BACKEND,
        "error": LAST_DETECTOR_ERROR,
        "torch_available": torch is not None,
        "ultralytics_available": YOLO is not None,
    }
