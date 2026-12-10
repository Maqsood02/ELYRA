"""
Exact CNN architecture definition from Emotion_Recognition_CNN (1).ipynb (Cell 13).

Model Name: Custom_CNN_Emotion_Recognition
Input Shape: (48, 48, 1)
Output Classes: 7 ['angry', 'disgust', 'fear', 'happy', 'neutral', 'sad', 'surprise']
Total Parameters: 1,470,055 (1,469,095 trainable, 960 non-trainable)
"""

from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, List, Optional
import numpy as np
from numpy.lib.stride_tricks import as_strided

EMOTIONS: List[str] = [
    "angry",
    "disgust",
    "fear",
    "happy",
    "neutral",
    "sad",
    "surprise",
]

INPUT_SHAPE = (48, 48, 1)
NUM_CLASSES = 7
EXPECTED_TOTAL_PARAMS = 1_470_055


def _fast_conv2d(x: np.ndarray, w: np.ndarray, b: np.ndarray, pad: int = 1) -> np.ndarray:
    """Vectorized 2D convolution for 4D tensor (N, H, W, C) using strided views."""
    N, H, W, in_c = x.shape
    kh, kw, _, out_c = w.shape
    if pad > 0:
        x_pad = np.pad(x, ((0, 0), (pad, pad), (pad, pad), (0, 0)), mode="constant")
    else:
        x_pad = x
    sN, sH, sW, sC = x_pad.strides
    windows = as_strided(
        x_pad,
        shape=(N, H, W, kh, kw, in_c),
        strides=(sN, sH, sW, sH, sW, sC),
        writeable=False,
    )
    return np.tensordot(windows, w, axes=((3, 4, 5), (0, 1, 2))) + b


def _maxpool2d(x: np.ndarray) -> np.ndarray:
    """Vectorized 2x2 max-pooling."""
    N, H, W, C = x.shape
    return x.reshape(N, H // 2, 2, W // 2, 2, C).max(axis=(2, 4))


def _batchnorm(
    x: np.ndarray,
    gamma: np.ndarray,
    beta: np.ndarray,
    mean: np.ndarray,
    var: np.ndarray,
    eps: float = 1e-5,
) -> np.ndarray:
    inv_std = 1.0 / np.sqrt(var + eps)
    return (x - mean) * (gamma * inv_std) + beta


def _relu(x: np.ndarray) -> np.ndarray:
    return np.maximum(x, 0.0)


def _softmax(x: np.ndarray) -> np.ndarray:
    e = np.exp(x - np.max(x, axis=-1, keepdims=True))
    return e / np.sum(e, axis=-1, keepdims=True)


class CustomCnnLayer:
    """Represents a layer in Custom_CNN_Emotion_Recognition for weight parity with Keras."""

    def __init__(self, name: str, shapes: List[tuple]) -> None:
        self.name = name
        self.shapes = shapes
        self.weights = [np.zeros(s, dtype=np.float32) for s in shapes]

    def get_weights(self) -> List[np.ndarray]:
        return self.weights

    def set_weights(self, weights: List[np.ndarray]) -> None:
        if len(weights) != len(self.shapes):
            raise ValueError(f"Layer {self.name} expects {len(self.shapes)} weights, got {len(weights)}")
        for idx, (w, s) in enumerate(zip(weights, self.shapes)):
            if w.shape != s:
                raise ValueError(f"Layer {self.name} weight {idx} expected shape {s}, got {w.shape}")
        self.weights = [np.asarray(w, dtype=np.float32) for w in weights]


class NumpyCustomCNN:
    """
    High-performance pure-NumPy inference engine for Custom_CNN_Emotion_Recognition.
    Matches exact 1,470,055 parameter weights architecture and provides zero-dependency
    inference when running under Python environments (such as Python 3.14 on Windows).
    """

    def __init__(self) -> None:
        self.name = "Custom_CNN_Emotion_Recognition"
        self.input_shape = (None, 48, 48, 1)
        self.output_shape = (None, NUM_CLASSES)

        # Exact 12 weighted layers matching notebook Cell 13
        self.layer_conv1 = CustomCnnLayer("conv2d", [(3, 3, 1, 32), (32,)])
        self.layer_bn1 = CustomCnnLayer("batch_normalization", [(32,), (32,), (32,), (32,)])
        self.layer_conv2 = CustomCnnLayer("conv2d_1", [(3, 3, 32, 32), (32,)])

        self.layer_conv3 = CustomCnnLayer("conv2d_2", [(3, 3, 32, 64), (64,)])
        self.layer_bn2 = CustomCnnLayer("batch_normalization_1", [(64,), (64,), (64,), (64,)])
        self.layer_conv4 = CustomCnnLayer("conv2d_3", [(3, 3, 64, 64), (64,)])

        self.layer_conv5 = CustomCnnLayer("conv2d_4", [(3, 3, 64, 128), (128,)])
        self.layer_bn3 = CustomCnnLayer("batch_normalization_2", [(128,), (128,), (128,), (128,)])
        self.layer_conv6 = CustomCnnLayer("conv2d_5", [(3, 3, 128, 128), (128,)])

        self.layer_dense1 = CustomCnnLayer("dense", [(4608, 256), (256,)])
        self.layer_bn4 = CustomCnnLayer("batch_normalization_3", [(256,), (256,), (256,), (256,)])
        self.layer_dense2 = CustomCnnLayer("dense_1", [(256, NUM_CLASSES), (NUM_CLASSES,)])

        self.layers = [
            self.layer_conv1,
            self.layer_bn1,
            self.layer_conv2,
            self.layer_conv3,
            self.layer_bn2,
            self.layer_conv4,
            self.layer_conv5,
            self.layer_bn3,
            self.layer_conv6,
            self.layer_dense1,
            self.layer_bn4,
            self.layer_dense2,
        ]

    def count_params(self) -> int:
        return sum(sum(w.size for w in l.get_weights()) for l in self.layers)

    def __call__(self, tensor: np.ndarray, training: bool = False) -> np.ndarray:
        """
        Forward pass for (N, 48, 48, 1) or (48, 48, 1) input tensor.
        Returns (N, 7) softmax probabilities.
        """
        arr = np.asarray(tensor, dtype=np.float32)
        if arr.ndim == 3:
            arr = np.expand_dims(arr, axis=0)
        if arr.shape[1:] != (48, 48, 1):
            raise ValueError(f"Input shape must be (N, 48, 48, 1), got {arr.shape}")

        # Block 1: Conv -> BN -> Conv -> MaxPool
        x = _fast_conv2d(arr, self.layer_conv1.weights[0], self.layer_conv1.weights[1], pad=1)
        x = _batchnorm(
            x,
            self.layer_bn1.weights[0],
            self.layer_bn1.weights[1],
            self.layer_bn1.weights[2],
            self.layer_bn1.weights[3],
        )
        x = _relu(x)
        x = _fast_conv2d(x, self.layer_conv2.weights[0], self.layer_conv2.weights[1], pad=1)
        x = _relu(x)
        x = _maxpool2d(x)  # (N, 24, 24, 32)

        # Block 2: Conv -> BN -> Conv -> MaxPool
        x = _fast_conv2d(x, self.layer_conv3.weights[0], self.layer_conv3.weights[1], pad=1)
        x = _batchnorm(
            x,
            self.layer_bn2.weights[0],
            self.layer_bn2.weights[1],
            self.layer_bn2.weights[2],
            self.layer_bn2.weights[3],
        )
        x = _relu(x)
        x = _fast_conv2d(x, self.layer_conv4.weights[0], self.layer_conv4.weights[1], pad=1)
        x = _relu(x)
        x = _maxpool2d(x)  # (N, 12, 12, 64)

        # Block 3: Conv -> BN -> Conv -> MaxPool
        x = _fast_conv2d(x, self.layer_conv5.weights[0], self.layer_conv5.weights[1], pad=1)
        x = _batchnorm(
            x,
            self.layer_bn3.weights[0],
            self.layer_bn3.weights[1],
            self.layer_bn3.weights[2],
            self.layer_bn3.weights[3],
        )
        x = _relu(x)
        x = _fast_conv2d(x, self.layer_conv6.weights[0], self.layer_conv6.weights[1], pad=1)
        x = _relu(x)
        x = _maxpool2d(x)  # (N, 6, 6, 128)

        # Dense classification head
        flattened = x.reshape(arr.shape[0], -1)  # (N, 4608)
        dense1 = flattened @ self.layer_dense1.weights[0] + self.layer_dense1.weights[1]
        dense1 = _batchnorm(
            dense1,
            self.layer_bn4.weights[0],
            self.layer_bn4.weights[1],
            self.layer_bn4.weights[2],
            self.layer_bn4.weights[3],
        )
        dense1 = _relu(dense1)
        logits = dense1 @ self.layer_dense2.weights[0] + self.layer_dense2.weights[1]
        probs = _softmax(logits)
        return probs


def build_custom_cnn_architecture():
    """Construct the exact Custom_CNN_Emotion_Recognition Sequential model from Cell 13."""
    try:
        import tensorflow as tf  # type: ignore
        from tensorflow.keras import layers, models  # type: ignore

        model = models.Sequential(
            [
                layers.Input(shape=INPUT_SHAPE),
                # Block 1
                layers.Conv2D(32, (3, 3), padding="same", activation="relu"),
                layers.BatchNormalization(),
                layers.Conv2D(32, (3, 3), padding="same", activation="relu"),
                layers.MaxPooling2D((2, 2)),
                layers.Dropout(0.25),
                # Block 2
                layers.Conv2D(64, (3, 3), padding="same", activation="relu"),
                layers.BatchNormalization(),
                layers.Conv2D(64, (3, 3), padding="same", activation="relu"),
                layers.MaxPooling2D((2, 2)),
                layers.Dropout(0.25),
                # Block 3
                layers.Conv2D(128, (3, 3), padding="same", activation="relu"),
                layers.BatchNormalization(),
                layers.Conv2D(128, (3, 3), padding="same", activation="relu"),
                layers.MaxPooling2D((2, 2)),
                layers.Dropout(0.30),
                # Classification head
                layers.Flatten(),
                layers.Dense(256, activation="relu"),
                layers.BatchNormalization(),
                layers.Dropout(0.50),
                layers.Dense(NUM_CLASSES, activation="softmax"),
            ],
            name="Custom_CNN_Emotion_Recognition",
        )
        return model
    except (ImportError, Exception):
        return NumpyCustomCNN()


def load_weights_from_npz(model: Any, npz_path: Path) -> None:
    """
    Restore weights exported via notebook Cell 41 (`emotion_custom_cnn_weights.npz`).
    Keys follow `layer_{index}_weight_{weight_index}` for all layers carrying weights (32 arrays).
    Compatible with both TensorFlow Keras Sequential and NumpyCustomCNN models.
    """
    archive = np.load(npz_path, allow_pickle=False)
    grouped: Dict[int, Dict[int, np.ndarray]] = {}
    for key in archive.files:
        parts = key.split("_")
        # format: layer_{idx}_weight_{widx}
        if len(parts) != 4 or parts[0] != "layer" or parts[2] != "weight":
            raise ValueError(f"Unexpected weight key format in NPZ archive: {key}")
        layer_idx = int(parts[1])
        weight_idx = int(parts[3])
        grouped.setdefault(layer_idx, {})[weight_idx] = archive[key]

    weighted_layers = [layer for layer in model.layers if len(layer.get_weights()) > 0]
    sorted_layer_indices = sorted(grouped.keys())
    if len(sorted_layer_indices) != len(weighted_layers):
        raise ValueError(
            f"Weight layer count mismatch: archive has {len(sorted_layer_indices)} layers, "
            f"model expects {len(weighted_layers)} weighted layers."
        )

    for layer, archive_layer_idx in zip(weighted_layers, sorted_layer_indices):
        weight_map = grouped[archive_layer_idx]
        ordered_weights = [weight_map[idx] for idx in sorted(weight_map.keys())]
        expected_shapes = [w.shape for w in layer.get_weights()]
        actual_shapes = [w.shape for w in ordered_weights]
        if expected_shapes != actual_shapes:
            raise ValueError(
                f"Shape mismatch on layer '{layer.name}': expected {expected_shapes}, got {actual_shapes}"
            )
        layer.set_weights(ordered_weights)
