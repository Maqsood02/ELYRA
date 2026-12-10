# ELYRA Model Technical Specification

This specification is derived strictly from the supplied notebook `Emotion_Recognition_CNN (1).ipynb` (72 cells, trained on Google Colab Tesla T4 GPU with TensorFlow `2.21.0`).

## 1. Model Comparison Performed in Notebook (Cell 67)

| Model | Validation Accuracy | Test Accuracy | Test Loss | Macro F1 | Weighted F1 | Selected |
|---|---:|---:|---:|---:|---:|---|
| **Original Custom CNN** (`Custom_CNN_Emotion_Recognition`) | **61.98%** | **61.28%** | **1.0882** | **59.69%** | **61.21%** | **Yes** |
| MobileNetV2 Fine-tuned (`MobileNetV2_Emotion_Recognition`) | 55.90% | 55.71% | 1.1706 | 53.58% | 54.73% | No |
| Improved Custom CNN (`Improved_Emotion_CNN`) | 58.47% | 57.51% | 1.1510 | 52.97% | 57.77% | No |

The selected primary model for ELYRA is **`Custom_CNN_Emotion_Recognition`**.

## 2. Dataset & Class Mapping

- **Dataset**: FER-2013 (`fer2013_processed.zip`)
- **Splits**:
  - Train: `22,968` `.jpg` images
  - Validation: `5,741` `.jpg` images
  - Test: `7,178` `.jpg` images
- **Fixed Class Index Mapping (`EMOTIONS`)**:
  - `0`: `angry`
  - `1`: `disgust`
  - `2`: `fear`
  - `3`: `happy`
  - `4`: `neutral`
  - `5`: `sad`
  - `6`: `surprise`

## 3. Exact Architecture (`Custom_CNN_Emotion_Recognition`)

- **Input**: `(None, 48, 48, 1)`
- **Block 1**: `Conv2D(32, (3,3), padding="same", activation="relu")` -> `BatchNormalization()` -> `Conv2D(32, (3,3), padding="same", activation="relu")` -> `MaxPooling2D((2,2))` -> `Dropout(0.25)`
- **Block 2**: `Conv2D(64, (3,3), padding="same", activation="relu")` -> `BatchNormalization()` -> `Conv2D(64, (3,3), padding="same", activation="relu")` -> `MaxPooling2D((2,2))` -> `Dropout(0.25)`
- **Block 3**: `Conv2D(128, (3,3), padding="same", activation="relu")` -> `BatchNormalization()` -> `Conv2D(128, (3,3), padding="same", activation="relu")` -> `MaxPooling2D((2,2))` -> `Dropout(0.30)`
- **Classification Head**: `Flatten()` -> `Dense(256, activation="relu")` -> `BatchNormalization()` -> `Dropout(0.50)` -> `Dense(7, activation="softmax")`
- **Parameter Count**: `1,470,055` total (`1,469,095` trainable, `960` non-trainable)

## 4. Training Configuration & Per-Class Test Metrics

- **Optimizer**: `Adam(learning_rate=0.001)`
- **Loss**: `sparse_categorical_crossentropy`
- **Batch Size**: `64`
- **Class Weights**: Balanced (`angry`: `1.0266`, `disgust`: `9.4016`, `fear`: `1.0010`, `happy`: `0.5685`, `neutral`: `0.8261`, `sad`: `0.8492`, `surprise`: `1.2933`)
- **Epochs**: Configured `30`, stopped at `26` via `EarlyStopping(patience=5, restore_best_weights=True)`, best epoch `21` (`val_loss = 1.0793`, `val_accuracy = 0.6198`).
- **Per-class Test Report (`7,178` samples)**:
  - `angry` (958): P `0.5142` / R `0.5303` / F1 `0.5221`
  - `disgust` (111): P `0.5982` / R `0.6036` / F1 `0.6009`
  - `fear` (1024): P `0.4678` / R `0.3828` / F1 `0.4211`
  - `happy` (1774): P `0.8486` / R `0.7965` / F1 `0.8218`
  - `neutral` (1233): P `0.5476` / R `0.5929` / F1 `0.5693`
  - `sad` (1247): P `0.4746` / R `0.5012` / F1 `0.4875`
  - `surprise` (831): P `0.7183` / R `0.7978` / F1 `0.7560`

## 5. Exact Inference Preprocessing Pipeline

Matches notebook Cells 6 & 8 exactly:
1. Locate face bounding box via MediaPipe / OpenCV and crop face ROI.
2. Convert cropped face image to single-channel grayscale (`1` channel).
3. Resize to `(48, 48)` using bilinear interpolation.
4. Cast to `float32` and divide by `255.0` once (`[0.0, 1.0]`).
5. Reshape to `(1, 48, 48, 1)` and run `Custom_CNN_Emotion_Recognition`.
6. Map output probability vector of length `7` strictly using `EMOTIONS`.
7. If `max(probabilities) < confidence_threshold` (default `0.45`), flag `uncertain: true`.

## 6. Current Weight Artifact Status

The uploaded notebook saved trained weights to Google Drive (`/content/drive/MyDrive/Emotion_Recognition_Project/models/`) and triggered browser downloads (`emotion_custom_cnn.keras`, `emotion_custom_cnn.h5`, `emotion_custom_cnn.weights.h5`, `emotion_custom_cnn_weights.npz`), which are not embedded inside `.ipynb` JSON.
Place one of those exported files inside `ai-service/model/` to activate live CNN predictions.

