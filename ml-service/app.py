"""
DISHA ML Microservice
Provides image-based cleanup verification using:
- Garbage detection (CNN/OpenCV)
- Before vs After image comparison (structural similarity)
- Confidence score generation
"""

import os
import cv2
import numpy as np
import httpx
from io import BytesIO
from PIL import Image
from pathlib import Path
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from dotenv import load_dotenv

from utils.image_utils import download_image, preprocess_image
from utils.similarity import compute_similarity
from utils.garbage_detector import detect_garbage, detect_clean_area
from utils.model_inference import load_cleanup_model, predict_cleanup_probability, describe_loaded_model
from utils.detector_inference import (
    load_object_detector,
    count_detections,
    compute_cleanup_percent,
    cleanup_percent_to_score,
    describe_detector,
    detector_debug_info,
)

load_dotenv(dotenv_path=Path(__file__).resolve().with_name('.env'), override=True)

app = FastAPI(title="DISHA ML Service", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

CONFIDENCE_THRESHOLD = float(os.getenv("CONFIDENCE_THRESHOLD", "0.60"))
MODEL_PATH = os.getenv("MODEL_PATH", "./models/cleanup_pair_classifier.keras")
MODEL_INPUT_SIZE = int(os.getenv("MODEL_INPUT_SIZE", "224"))
HEURISTIC_WEIGHT = float(os.getenv("HEURISTIC_WEIGHT", "0.65"))
TRAINED_MODEL_WEIGHT = float(os.getenv("TRAINED_MODEL_WEIGHT", "0.35"))


def env_bool(name: str, default: str = "false") -> bool:
    return os.getenv(name, default).strip().lower() in {"1", "true", "yes", "on"}


USE_OBJECT_DETECTOR = env_bool("USE_OBJECT_DETECTOR", "true")
DETECTOR_MODEL_PATH = os.getenv("DETECTOR_MODEL_PATH", "./best_trash_detector.pt/best")
DETECTOR_CONFIDENCE = float(os.getenv("DETECTOR_CONFIDENCE", "0.25"))
DETECTOR_IMAGE_SIZE = int(os.getenv("DETECTOR_IMAGE_SIZE", "640"))
DETECTION_WEIGHT = float(os.getenv("DETECTION_WEIGHT", "0.45"))

if not Path(DETECTOR_MODEL_PATH).is_absolute():
    DETECTOR_MODEL_PATH = str((Path(__file__).resolve().parent / DETECTOR_MODEL_PATH).resolve())

cleanup_model = load_cleanup_model(MODEL_PATH)
MODEL_VERSION = describe_loaded_model(MODEL_PATH, cleanup_model is not None)

detector_model = load_object_detector(DETECTOR_MODEL_PATH) if USE_OBJECT_DETECTOR else None
DETECTOR_VERSION = describe_detector(DETECTOR_MODEL_PATH, detector_model is not None)


class VerifyRequest(BaseModel):
    before_url: str
    after_url: str
    issue_id: str


class VerifyResponse(BaseModel):
    issue_id: str
    confidence_score: float
    garbage_detected: bool
    clean_area_confirmed: bool
    similarity_score: float
    heuristic_score: float
    model_score: float | None = None
    detections_before: int | None = None
    detections_after: int | None = None
    cleanup_percent: float | None = None
    detection_score: float | None = None
    detector_enabled: bool
    detector_loaded: bool
    detector_model_version: str
    model_version: str
    verdict: str


@app.get("/health")
def health():
    env_path = Path(__file__).resolve().with_name('.env')
    return {
        "status": "OK",
        "source_file": str(Path(__file__).resolve()),
        "env_file": str(env_path),
        "env_file_exists": env_path.exists(),
        "use_object_detector_raw": os.getenv("USE_OBJECT_DETECTOR"),
        "model": MODEL_VERSION,
        "trained_model_loaded": cleanup_model is not None,
        "model_path": MODEL_PATH,
        "detector_enabled": USE_OBJECT_DETECTOR,
        "detector_loaded": detector_model is not None,
        "detector_model": DETECTOR_VERSION,
        "detector_model_path": DETECTOR_MODEL_PATH,
        "detector_debug": detector_debug_info(),
        "threshold": CONFIDENCE_THRESHOLD,
    }


@app.post("/verify", response_model=VerifyResponse)
async def verify_cleanup(request: VerifyRequest):
    """
    ML Verification Workflow:
    1. Download before & after images
    2. Detect garbage in the BEFORE image
    3. Detect clean area in the AFTER image
    4. Compute structural similarity (SSIM) between images
    5. Generate composite confidence score
    6. Return verdict
    """
    try:
        # Step 1: Download images
        before_img = await download_image(request.before_url)
        after_img = await download_image(request.after_url)

        if before_img is None or after_img is None:
            raise HTTPException(status_code=400, detail="Could not download one or both images")

        # Step 2: Preprocess
        before_proc = preprocess_image(before_img)
        after_proc = preprocess_image(after_img)

        # Step 3: Garbage detection in before image
        garbage_score, garbage_detected = detect_garbage(before_proc)

        # Step 3b: Garbage detection in after image (used for cleanup delta)
        after_garbage_score, _ = detect_garbage(after_proc)

        # Step 4: Clean area detection in after image
        clean_score, clean_area_confirmed = detect_clean_area(after_proc)

        # Step 5: Image similarity (ensures before/after are from same location)
        similarity_score = compute_similarity(before_proc, after_proc)

        # Step 6: Composite heuristic score
        # Main signal: garbage reduction from before -> after.
        cleanup_delta = max(float(garbage_score) - float(after_garbage_score), 0.0)
        # Lower normalization divisor to make small but real cleanups count more.
        cleanup_delta_norm = min(cleanup_delta / 0.10, 1.0)

        after_cleanliness = max(1.0 - float(after_garbage_score), 0.0)
        combined_after_clean = max(after_cleanliness, float(clean_score))

        # Keep some location protection, but avoid over-penalizing normal camera angle shifts.
        location_gate = 0.70 + 0.30 * similarity_score

        if garbage_detected:
            heuristic_score = (
                0.70 * cleanup_delta_norm +
                0.20 * combined_after_clean +
                0.10 * similarity_score
            ) * location_gate
        else:
            # If garbage not clearly detected in before, keep stricter confidence.
            heuristic_score = (
                0.40 * cleanup_delta_norm +
                0.35 * combined_after_clean +
                0.25 * similarity_score
            ) * location_gate

        # Small practical boost for very clean AFTER with clear reduction.
        if cleanup_delta_norm >= 0.35 and after_garbage_score <= max(0.10, garbage_score * 0.75):
            heuristic_score = min(1.0, heuristic_score + 0.08)

        # Recovery boost: real-world clean images can still have edges/shadows.
        if clean_area_confirmed and similarity_score >= 0.08 and cleanup_delta_norm >= 0.20:
            heuristic_score = min(1.0, heuristic_score + 0.06)

        heuristic_score = min(max(float(heuristic_score), 0.0), 1.0)

        # Step 7: Trained model score (if available)
        model_score = None
        if cleanup_model is not None:
            model_score = predict_cleanup_probability(
                cleanup_model,
                before_proc,
                after_proc,
                image_size=MODEL_INPUT_SIZE,
            )

        # Step 7b: Object detector count-based score (optional)
        detections_before = None
        detections_after = None
        cleanup_percent = None
        detection_score = None

        if detector_model is not None:
            detections_before = count_detections(
                detector_model,
                before_proc,
                confidence=DETECTOR_CONFIDENCE,
                image_size=DETECTOR_IMAGE_SIZE,
            )
            detections_after = count_detections(
                detector_model,
                after_proc,
                confidence=DETECTOR_CONFIDENCE,
                image_size=DETECTOR_IMAGE_SIZE,
            )

            if detections_before is not None and detections_after is not None:
                cleanup_percent = compute_cleanup_percent(detections_before, detections_after)
                detection_score = cleanup_percent_to_score(cleanup_percent)

        # Step 8: Final confidence (hybrid fusion)
        weighted_scores = [(heuristic_score, HEURISTIC_WEIGHT)]
        if model_score is not None:
            weighted_scores.append((model_score, TRAINED_MODEL_WEIGHT))
        if detection_score is not None:
            weighted_scores.append((detection_score, DETECTION_WEIGHT))

        total_w = max(sum(w for _, w in weighted_scores), 1e-6)
        confidence_score = sum((w / total_w) * s for s, w in weighted_scores)

        confidence_score = min(max(float(confidence_score), 0.0), 1.0)

        # Verdict
        strong_cleanup = cleanup_delta_norm >= 0.55 and after_garbage_score <= max(0.08, garbage_score * 0.70)

        if cleanup_percent is not None:
            if cleanup_percent >= 60 and similarity_score >= 0.08:
                verdict = "VERIFIED"
            elif cleanup_percent >= 40 and clean_area_confirmed and confidence_score >= 0.50:
                verdict = "VERIFIED"
            elif cleanup_percent >= 10 or confidence_score >= 0.30:
                verdict = "NEEDS_REVIEW"
            else:
                verdict = "REJECTED"
        elif (
            garbage_detected
            and clean_area_confirmed
            and similarity_score >= 0.08
            and (cleanup_delta_norm >= 0.30 or clean_score >= 0.35)
        ):
            verdict = "VERIFIED"
        elif confidence_score >= CONFIDENCE_THRESHOLD and (clean_area_confirmed or cleanup_delta_norm >= 0.30):
            verdict = "VERIFIED"
        elif confidence_score >= 0.25 or clean_area_confirmed:
            verdict = "NEEDS_REVIEW"
        else:
            verdict = "REJECTED"

        return VerifyResponse(
            issue_id=request.issue_id,
            confidence_score=round(confidence_score, 4),
            garbage_detected=garbage_detected,
            clean_area_confirmed=clean_area_confirmed,
            similarity_score=round(float(similarity_score), 4),
            heuristic_score=round(float(heuristic_score), 4),
            model_score=round(float(model_score), 4) if model_score is not None else None,
            detections_before=detections_before,
            detections_after=detections_after,
            cleanup_percent=round(float(cleanup_percent), 2) if cleanup_percent is not None else None,
            detection_score=round(float(detection_score), 4) if detection_score is not None else None,
            detector_enabled=USE_OBJECT_DETECTOR,
            detector_loaded=detector_model is not None,
            detector_model_version=DETECTOR_VERSION,
            model_version=MODEL_VERSION,
            verdict=verdict,
        )

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"ML processing error: {str(e)}")


if __name__ == "__main__":
    import uvicorn
    port = int(os.getenv("PORT", 8000))
    uvicorn.run("app:app", host="0.0.0.0", port=port, reload=True)
