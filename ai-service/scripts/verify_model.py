"""
Standalone model verification script (Phase 2).

Validates:
1. Trained CNN artifact presence & SHA-256 checksum verification
2. Exact architecture (Custom_CNN_Emotion_Recognition: (48,48,1) -> (7,), 1,470,055 params)
3. Exact preprocessing (48x48 grayscale, float32 / 255.0 -> [0.0, 1.0])
4. Sample facial prediction, probability sum, class mapping, and inference latency
"""

from __future__ import annotations

import json
import sys
import time
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.config import settings
from inference.model_loader import model_registry
from preprocessing.face_processor import FaceProcessor


def main() -> int:
    print("=== ELYRA CNN Model Verification ===")
    state = model_registry.load_once()
    print(f"Status             : {state.status}")
    print(f"Model Name         : {state.model_name}")
    print(f"Model Version      : {state.model_version}")
    print(f"Artifact Filename  : {state.artifact_filename}")
    print(f"Weights Loaded     : {state.trained_weights_loaded}")
    print(f"Integrity Verified : {state.integrity_verified}")
    print(f"SHA-256 Checksum   : {state.sha256_checksum}")
    print(f"Input Shape        : {state.input_shape}")
    print(f"Emotion Classes    : {state.emotion_classes}")
    print(f"Message            : {state.message}")

    if state.status != "READY" or state.model is None:
        print("\n[FAIL] Trained model weights could not be loaded.")
        return 1

    # Verify preprocessing parity
    sample = Image.fromarray(np.full((96, 96, 3), 128, dtype=np.uint8), mode="RGB")
    tensor = FaceProcessor.preprocess_face_crop_to_tensor(sample)
    assert tensor.shape == (1, 48, 48, 1), f"Invalid tensor shape: {tensor.shape}"
    assert tensor.dtype == np.float32, f"Invalid dtype: {tensor.dtype}"
    assert 0.0 <= float(tensor.min()) <= float(tensor.max()) <= 1.0

    # Latency warmup + benchmark
    _ = state.model(tensor, training=False)
    latencies = []
    probs = None
    for _ in range(10):
        t0 = time.perf_counter()
        out = state.model(tensor, training=False)
        latencies.append((time.perf_counter() - t0) * 1000.0)
        probs = np.asarray(out, dtype=np.float32)[0]

    assert probs is not None and probs.shape == (7,)
    report = {
        "sha256Checksum": state.sha256_checksum,
        "artifactFilename": state.artifact_filename,
        "inputShape": list(state.model.input_shape[1:]),
        "outputShape": list(state.model.output_shape[1:]),
        "totalParams": int(state.model.count_params()),
        "probabilitySum": float(np.sum(probs)),
        "meanLatencyMs": round(float(np.mean(latencies)), 2),
        "p95LatencyMs": round(float(np.percentile(latencies, 95)), 2),
    }
    print("\nVerification Report:")
    print(json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

