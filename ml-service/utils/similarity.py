import cv2
import numpy as np
from utils.image_utils import to_gray


def compute_ssim(img1: np.ndarray, img2: np.ndarray) -> float:
    """
    Structural Similarity Index (SSIM) between two images.
    Higher score = more structurally similar (same location).
    Returns value between 0 and 1.
    """
    g1 = to_gray(img1).astype(np.float64)
    g2 = to_gray(img2).astype(np.float64)

    C1 = (0.01 * 255) ** 2
    C2 = (0.03 * 255) ** 2

    mu1 = cv2.GaussianBlur(g1, (11, 11), 1.5)
    mu2 = cv2.GaussianBlur(g2, (11, 11), 1.5)

    mu1_sq = mu1 ** 2
    mu2_sq = mu2 ** 2
    mu1_mu2 = mu1 * mu2

    sigma1_sq = cv2.GaussianBlur(g1 ** 2, (11, 11), 1.5) - mu1_sq
    sigma2_sq = cv2.GaussianBlur(g2 ** 2, (11, 11), 1.5) - mu2_sq
    sigma12 = cv2.GaussianBlur(g1 * g2, (11, 11), 1.5) - mu1_mu2

    ssim_map = ((2 * mu1_mu2 + C1) * (2 * sigma12 + C2)) / (
        (mu1_sq + mu2_sq + C1) * (sigma1_sq + sigma2_sq + C2)
    )
    return float(np.mean(ssim_map))


def compute_histogram_similarity(img1: np.ndarray, img2: np.ndarray) -> float:
    """Histogram correlation between two grayscale images."""
    g1 = to_gray(img1)
    g2 = to_gray(img2)
    h1 = cv2.calcHist([g1], [0], None, [256], [0, 256])
    h2 = cv2.calcHist([g2], [0], None, [256], [0, 256])
    cv2.normalize(h1, h1)
    cv2.normalize(h2, h2)
    score = cv2.compareHist(h1, h2, cv2.HISTCMP_CORREL)
    return max(0.0, float(score))


def compute_similarity(img1: np.ndarray, img2: np.ndarray) -> float:
    """
    Combined location similarity score using SSIM + histogram correlation.
    We want moderate similarity (same place, but cleaner) rather than 1.0 (identical).
    Ideal range for a cleaned location: 0.4 – 0.85.
    """
    ssim = compute_ssim(img1, img2)
    hist_sim = compute_histogram_similarity(img1, img2)

    # Weighted combination
    combined = 0.6 * ssim + 0.4 * hist_sim

    # Penalize if images are TOO identical (no change at all)
    if combined > 0.97:
        combined = 0.60

    return min(max(combined, 0.0), 1.0)
