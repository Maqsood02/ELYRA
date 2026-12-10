"""Configuration settings for the ELYRA Python AI Inference Service."""

from __future__ import annotations

import os
from pathlib import Path
from typing import List, Optional

try:
    from dotenv import load_dotenv
except ImportError:  # pragma: no cover
    def load_dotenv(*_args, **_kwargs):
        return False

from pydantic import BaseModel

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")
load_dotenv(BASE_DIR.parent / ".env")


class Settings(BaseModel):
    service_name: str = "elyra-ai-inference"
    host: str = os.getenv("ELYRA_AI_HOST", "0.0.0.0")
    port: int = int(os.getenv("ELYRA_AI_PORT", "8001"))
    internal_service_token: str = os.getenv(
        "ELYRA_AI_INTERNAL_SERVICE_TOKEN",
        "dev-internal-ai-secret-change-in-production",
    )
    model_dir: Path = Path(os.getenv("ELYRA_AI_MODEL_DIR", str(BASE_DIR / "model")))
    metadata_path: Path = Path(os.getenv("ELYRA_AI_METADATA_PATH", str(BASE_DIR / "model_metadata.json")))
    expected_model_sha256: Optional[str] = os.getenv("ELYRA_AI_EXPECTED_MODEL_SHA256") or None
    confidence_threshold: float = float(os.getenv("ELYRA_AI_CONFIDENCE_THRESHOLD", "0.45"))
    max_image_bytes: int = int(os.getenv("ELYRA_AI_MAX_IMAGE_BYTES", str(2 * 1024 * 1024)))
    max_image_dimension: int = int(os.getenv("ELYRA_AI_MAX_IMAGE_DIMENSION", "2048"))
    min_face_dimension: int = int(os.getenv("ELYRA_AI_MIN_FACE_DIMENSION", "24"))
    emotions: List[str] = [
        "angry",
        "disgust",
        "fear",
        "happy",
        "neutral",
        "sad",
        "surprise",
    ]


settings = Settings()
