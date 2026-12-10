"""Tests for ELYRA AI service: security, SHA-256 verification, preprocessing, and inference."""

from __future__ import annotations

import base64
import hashlib
import io
import sys
from pathlib import Path

import numpy as np
import pytest
from fastapi import HTTPException
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.config import settings
from app.schemas import InferenceRequest
from app.security import compute_file_sha256, decode_and_validate_image, require_internal_service_token, verify_model_integrity
from inference.architecture import EMOTIONS
from inference.model_loader import LoadedModelState, model_registry
from main import app, health_check, predict_expression
from preprocessing.face_processor import FaceProcessor


def _make_png_b64(width: int = 96, height: int = 96, value: int = 128) -> str:
    arr = np.full((height, width, 3), value, dtype=np.uint8)
    img = Image.fromarray(arr, mode="RGB")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("ascii")


def test_exact_notebook_emotion_class_order():
    assert EMOTIONS == [
        "angry",
        "disgust",
        "fear",
        "happy",
        "neutral",
        "sad",
        "surprise",
    ]


def test_preprocessing_matches_notebook_normalization():
    img = Image.fromarray(np.full((120, 120, 3), 255, dtype=np.uint8), mode="RGB")
    tensor = FaceProcessor.preprocess_face_crop_to_tensor(img)
    assert tensor.shape == (1, 48, 48, 1)
    assert tensor.dtype == np.float32
    assert np.isclose(float(tensor.min()), 1.0)
    assert np.isclose(float(tensor.max()), 1.0)

    img_zero = Image.fromarray(np.zeros((120, 120, 3), dtype=np.uint8), mode="RGB")
    tensor_zero = FaceProcessor.preprocess_face_crop_to_tensor(img_zero)
    assert np.isclose(float(tensor_zero.max()), 0.0)


def test_sha256_integrity_verification(tmp_path: Path):
    artifact = tmp_path / "dummy.keras"
    artifact.write_bytes(b"elyra-model-weights-test")
    expected = hashlib.sha256(b"elyra-model-weights-test").hexdigest()

    assert compute_file_sha256(artifact) == expected
    actual, ok, _ = verify_model_integrity(artifact, expected)
    assert ok is True
    assert actual == expected

    _, ok_bad, msg = verify_model_integrity(artifact, "0" * 64)
    assert ok_bad is False
    assert "mismatch" in msg.lower()


def test_internal_endpoint_requires_valid_service_token():
    registered_paths = {route.path for route in app.routes}
    assert "/internal/inference/predict" in registered_paths
    assert "/internal/model/status" in registered_paths
    assert "/health" in registered_paths

    with pytest.raises(HTTPException) as missing_exc:
        require_internal_service_token(None)
    assert missing_exc.value.status_code == 401

    with pytest.raises(HTTPException) as invalid_exc:
        require_internal_service_token("wrong-token")
    assert invalid_exc.value.status_code == 401

    # Valid token passes cleanly
    require_internal_service_token(settings.internal_service_token)


def test_missing_weights_returns_503_and_does_not_fabricate_predictions():
    original_state = model_registry.state
    try:
        model_registry.state = LoadedModelState(
            status="WEIGHTS_MISSING",
            model=None,
            trained_weights_loaded=False,
            integrity_verified=False,
            message="Trained weights missing.",
        )
        health = health_check()
        assert health.trainedWeightsLoaded is False
        assert health.status == "WEIGHTS_MISSING"

        with pytest.raises(HTTPException) as exc:
            predict_expression(InferenceRequest(image=_make_png_b64(), is_pre_cropped=True))
        assert exc.value.status_code == 503
        assert exc.value.detail["errorCode"] == "WEIGHTS_MISSING"
    finally:
        model_registry.state = original_state


def test_inference_engine_with_deterministic_cnn_callable():
    class DeterministicModelStub:
        def __call__(self, tensor: np.ndarray, training: bool = False):
            assert tensor.shape == (1, 48, 48, 1)
            assert tensor.dtype == np.float32
            assert training is False
            return np.array([[0.02, 0.01, 0.03, 0.84, 0.05, 0.02, 0.03]], dtype=np.float32)

    original_state = model_registry.state
    try:
        model_registry.state = LoadedModelState(
            status="READY",
            model=DeterministicModelStub(),
            trained_weights_loaded=True,
            integrity_verified=True,
            sha256_checksum="a" * 64,
            artifact_filename="emotion_custom_cnn.keras",
            message="Loaded for test",
        )
        body = predict_expression(InferenceRequest(image=_make_png_b64(), is_pre_cropped=True))
        assert body.success is True
        assert body.predictedExpression == "happy"
        assert body.uncertain is False
        assert pytest.approx(body.confidence, abs=1e-4) == 0.84
        assert list(body.probabilities.keys()) == EMOTIONS
    finally:
        model_registry.state = original_state


def test_uncertain_prediction_threshold_behavior():
    class LowConfidenceModelStub:
        def __call__(self, tensor: np.ndarray, training: bool = False):
            return np.array([[0.18, 0.12, 0.14, 0.22, 0.14, 0.10, 0.10]], dtype=np.float32)

    original_state = model_registry.state
    try:
        model_registry.state = LoadedModelState(
            status="READY",
            model=LowConfidenceModelStub(),
            trained_weights_loaded=True,
            integrity_verified=True,
            sha256_checksum="b" * 64,
            artifact_filename="emotion_custom_cnn.keras",
            message="Loaded for uncertainty test",
        )
        body = predict_expression(InferenceRequest(image=_make_png_b64(), is_pre_cropped=True))
        assert body.uncertain is True
        assert body.predictedExpression == "uncertain"
        assert pytest.approx(body.confidence, abs=1e-4) == 0.22
    finally:
        model_registry.state = original_state


def test_rejects_invalid_image_payload():
    with pytest.raises(HTTPException) as exc:
        decode_and_validate_image("not-valid-base64-at-all!!!")
    assert exc.value.status_code == 400
