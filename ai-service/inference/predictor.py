"""Thread-safe inference engine wrapping the singleton trained CNN model."""

from __future__ import annotations

import threading
import time
from typing import Dict

import numpy as np
from fastapi import HTTPException, status

from app.config import settings
from app.schemas import InferenceResponse
from inference.model_loader import model_registry
from preprocessing.face_processor import ProcessedFaceResult


class EmotionPredictor:
    """Runs inference against the loaded Custom_CNN_Emotion_Recognition model."""

    def __init__(self) -> None:
        self._lock = threading.Lock()

    def predict(self, processed: ProcessedFaceResult) -> InferenceResponse:
        state = model_registry.state
        if state.status != "READY" or state.model is None or not state.trained_weights_loaded:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail={
                    "errorCode": state.status,
                    "message": state.message,
                },
            )

        if not processed.face_detected:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={
                    "errorCode": "NO_FACE_DETECTED",
                    "message": "No human face detected in the provided frame.",
                },
            )

        start_ns = time.perf_counter_ns()
        with self._lock:
            # Direct model call avoids Keras predict() dataset overhead on single-frame low-latency inference
            raw_output = state.model(processed.tensor, training=False)
            probs_np = np.asarray(raw_output, dtype=np.float32)[0]
        elapsed_ms = (time.perf_counter_ns() - start_ns) / 1_000_000.0

        if probs_np.shape != (len(state.emotion_classes),):
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="CNN prediction output vector dimension mismatch.",
            )

        # Normalize numerically if floating point drift occurs; preserve softmax distribution
        probs_sum = float(np.sum(probs_np))
        if probs_sum > 0.0 and abs(probs_sum - 1.0) > 1e-3:
            probs_np = probs_np / probs_sum

        probabilities: Dict[str, float] = {
            emotion: round(float(prob), 6)
            for emotion, prob in zip(state.emotion_classes, probs_np)
        }

        best_idx = int(np.argmax(probs_np))
        best_emotion = state.emotion_classes[best_idx]
        best_confidence = round(float(probs_np[best_idx]), 6)
        is_uncertain = best_confidence < settings.confidence_threshold

        return InferenceResponse(
            success=True,
            modelVersion=state.model_version,
            modelName=state.model_name,
            predictedExpression="uncertain" if is_uncertain else best_emotion,
            confidence=best_confidence,
            uncertain=is_uncertain,
            confidenceThreshold=settings.confidence_threshold,
            probabilities=probabilities,
            faceDetected=True,
            facesCount=processed.faces_count,
            selectedFace=processed.selected_face,
            allFaces=processed.all_faces,
            inferenceLatencyMs=round(elapsed_ms, 2),
            preprocessingApplied=processed.preprocessing_applied,
        )


emotion_predictor = EmotionPredictor()

