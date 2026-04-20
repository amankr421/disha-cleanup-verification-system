import cv2
import numpy as np
import httpx
from PIL import Image
from io import BytesIO

TARGET_SIZE = (224, 224)


async def download_image(url: str) -> np.ndarray | None:
    """Download an image from URL and return as OpenCV BGR array."""
    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.get(url)
            response.raise_for_status()
        img = Image.open(BytesIO(response.content)).convert("RGB")
        return cv2.cvtColor(np.array(img), cv2.COLOR_RGB2BGR)
    except Exception as e:
        print(f"Image download error: {e}")
        return None


def preprocess_image(img: np.ndarray, size=TARGET_SIZE) -> np.ndarray:
    """Resize and normalize image for analysis."""
    resized = cv2.resize(img, size, interpolation=cv2.INTER_AREA)
    return resized


def to_gray(img: np.ndarray) -> np.ndarray:
    return cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)


def compute_histogram(img: np.ndarray) -> np.ndarray:
    gray = to_gray(img)
    hist = cv2.calcHist([gray], [0], None, [256], [0, 256])
    cv2.normalize(hist, hist)
    return hist
