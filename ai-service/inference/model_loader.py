"""Singleton model loader with SHA-256 verification and strict no-fake-weights policy."""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, List, Optional

from app.config import settings
from app.security import resolve_expected_sha256, verify_model_integrity
from inference.architecture import EMOTIONS, EXPECTED_TOTAL_PARAMS, build_custom_cnn_architecture, load_weights_from_npz

logger = logging.getLogger("elyra.ai.loader")

ARTIFACT_PRIORITY = [
    "emotion_custom_cnn.keras",
    "emotion_custom_cnn.h5",
    "emotion_custom_cnn.weights.h5",
    "emotion_custom_cnn_weights.npz",
]


@dataclass
class LoadedModelState:
    status: str  # READY | WEIGHTS_MISSING | INTEGRITY_FAILED | ERROR
    model: Optional[Any] = None
    model_name: str = "Custom_CNN_Emotion_Recognition"
    model_version: str = "1.0.0-fer2013"
    trained_weights_loaded: bool = False
    integrity_verified: bool = False
    sha256_checksum: Optional[str] = None
    artifact_filename: Optional[str] = None
    input_shape: List[int] = field(default_factory=lambda: [48, 48, 1])
    emotion_classes: List[str] = field(default_factory=lambda: list(EMOTIONS))
    message: str = ""


class ModelRegistry:
    """Loads the trained CNN model once at startup and validates architecture + SHA-256."""

    def __init__(self) -> None:
        self.state = LoadedModelState(status="WEIGHTS_MISSING")
        self._attempted = False

    def ensure_loaded(self) -> LoadedModelState:
        """Lazy-load once if lifespan was bypassed (e.g. serverless ASGI wrappers)."""
        if not self._attempted and not self.state.message:
            return self.load_once()
        return self.state

    def _load_metadata(self) -> dict:
        if settings.metadata_path.is_file():
            return json.loads(settings.metadata_path.read_text(encoding="utf-8"))
        return {}

    def _find_artifact(self, model_dir: Path) -> Optional[Path]:
        for filename in ARTIFACT_PRIORITY:
            candidate = model_dir / filename
            if candidate.is_file() and candidate.stat().st_size > 0:
                return candidate
        return None

    def load_once(self) -> LoadedModelState:
        self._attempted = True
        metadata = self._load_metadata()
        model_name = metadata.get("modelName", "Custom_CNN_Emotion_Recognition")
        model_version = metadata.get("modelVersion", "1.0.0-fer2013")
        emotion_classes = metadata.get("emotionClasses", list(EMOTIONS))

        artifact_path = self._find_artifact(settings.model_dir)
        if artifact_path is None:
            self.state = LoadedModelState(
                status="WEIGHTS_MISSING",
                model=None,
                model_name=model_name,
                model_version=model_version,
                trained_weights_loaded=False,
                integrity_verified=False,
                sha256_checksum=None,
                artifact_filename=None,
                input_shape=[48, 48, 1],
                emotion_classes=emotion_classes,
                message=(
                    "Trained CNN weights artifact not found in ai-service/model/. "
                    "Place emotion_custom_cnn.keras (or .h5 / .weights.h5 / _weights.npz) "
                    "from Emotion_Recognition_CNN (1).ipynb into ai-service/model/."
                ),
            )
            logger.warning(self.state.message)
            return self.state

        expected_sha256 = resolve_expected_sha256(settings.model_dir, settings.expected_model_sha256)
        actual_sha256, verified, integrity_msg = verify_model_integrity(artifact_path, expected_sha256)
        if not verified:
            self.state = LoadedModelState(
                status="INTEGRITY_FAILED",
                model=None,
                model_name=model_name,
                model_version=model_version,
                trained_weights_loaded=False,
                integrity_verified=False,
                sha256_checksum=actual_sha256,
                artifact_filename=artifact_path.name,
                input_shape=[48, 48, 1],
                emotion_classes=emotion_classes,
                message=integrity_msg,
            )
            logger.error(integrity_msg)
            return self.state

        try:
            filename = artifact_path.name
            if filename.endswith(".npz"):
                model = build_custom_cnn_architecture()
                load_weights_from_npz(model, artifact_path)
            elif filename.endswith(".weights.h5"):
                try:
                    import tensorflow as tf  # type: ignore
                    model = build_custom_cnn_architecture()
                    model.load_weights(artifact_path)
                except ImportError:
                    raise RuntimeError("TensorFlow is required to load .weights.h5 files. Please use .npz format on Python 3.14+.")
            elif filename.endswith(".keras") or filename == "emotion_custom_cnn.h5":
                try:
                    import tensorflow as tf  # type: ignore
                    model = tf.keras.models.load_model(artifact_path, compile=False)
                except ImportError:
                    raise RuntimeError("TensorFlow is required to load .keras files. Please use .npz format on Python 3.14+.")
            else:
                raise ValueError(f"Unsupported artifact format: {filename}")

            # Verify exact input/output shape and parameter count
            if tuple(model.input_shape[1:]) != (48, 48, 1):
                raise ValueError(f"Unexpected model input shape: {model.input_shape}")
            if tuple(model.output_shape[1:]) != (len(emotion_classes),):
                raise ValueError(f"Unexpected model output shape: {model.output_shape}")
            if model.count_params() != EXPECTED_TOTAL_PARAMS:
                raise ValueError(
                    f"Model parameter count ({model.count_params()}) does not match notebook Custom CNN ({EXPECTED_TOTAL_PARAMS})."
                )

            self.state = LoadedModelState(
                status="READY",
                model=model,
                model_name=model_name,
                model_version=model_version,
                trained_weights_loaded=True,
                integrity_verified=True,
                sha256_checksum=actual_sha256,
                artifact_filename=filename,
                input_shape=[48, 48, 1],
                emotion_classes=emotion_classes,
                message=f"Trained CNN loaded from {filename}. {integrity_msg}",
            )
            logger.info(self.state.message)
            return self.state
        except Exception as exc:
            self.state = LoadedModelState(
                status="ERROR",
                model=None,
                model_name=model_name,
                model_version=model_version,
                trained_weights_loaded=False,
                integrity_verified=verified,
                sha256_checksum=actual_sha256,
                artifact_filename=artifact_path.name,
                input_shape=[48, 48, 1],
                emotion_classes=emotion_classes,
                message=f"Failed to load trained CNN artifact {artifact_path.name}: {exc}",
            )
            logger.exception("CNN model loading failed.")
            return self.state


model_registry = ModelRegistry()

