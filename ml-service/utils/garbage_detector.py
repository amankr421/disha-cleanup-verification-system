import cv2
import numpy as np
from utils.image_utils import to_gray


# HSV color ranges for common garbage indicators
GARBAGE_COLOR_RANGES = [
    # Brown/dark debris
    ((10, 50, 20), (25, 255, 200)),
    # Plastic bag white/grey
    ((0, 0, 180), (180, 30, 255)),
    # Dark stain / pollution
    ((0, 0, 0), (180, 255, 60)),
]

CLEAN_COLOR_RANGES = [
    # Green vegetation
    ((35, 40, 40), (85, 255, 255)),
    # Concrete / clean ground (light grey)
    ((0, 0, 150), (180, 30, 255)),
    # Clean road (mid-grey)
    ((0, 0, 100), (180, 20, 180)),
]


def _color_ratio(img_bgr: np.ndarray, color_ranges: list) -> float:
    hsv = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2HSV)
    total_pixels = hsv.shape[0] * hsv.shape[1]
    matched = 0
    for (lo, hi) in color_ranges:
        mask = cv2.inRange(hsv, np.array(lo), np.array(hi))
        matched += cv2.countNonZero(mask)
    return min(matched / total_pixels, 1.0)


def _edge_density(img_bgr: np.ndarray) -> float:
    """High edge density often correlates with cluttered/garbage areas."""
    gray = to_gray(img_bgr)
    edges = cv2.Canny(gray, 50, 150)
    return cv2.countNonZero(edges) / (edges.shape[0] * edges.shape[1])


def detect_garbage(img: np.ndarray) -> tuple[float, bool]:
    """
    Detect if the before image contains garbage/pollution.
    Returns (score, is_garbage_detected).
    """
    color_score = _color_ratio(img, GARBAGE_COLOR_RANGES)
    edge_score = _edge_density(img)

    # Combine: high edges + garbage colors → garbage present
    garbage_score = 0.55 * color_score + 0.45 * edge_score

    # Threshold for declaring garbage present
    detected = garbage_score > 0.12
    return float(garbage_score), detected


def detect_clean_area(img: np.ndarray) -> tuple[float, bool]:
    """
    Detect if the after image shows a clean environment.
    Returns (score, is_clean_confirmed).
    """
    clean_color_score = _color_ratio(img, CLEAN_COLOR_RANGES)
    edge_score = _edge_density(img)

    # Clean areas have lower edge density and cleaner colors
    clean_score = 0.65 * clean_color_score + 0.35 * (1.0 - min(edge_score * 3, 1.0))

    # Threshold tuned for real phone-camera variance and rough outdoor surfaces.
    confirmed = clean_score > 0.20
    return float(clean_score), confirmed
