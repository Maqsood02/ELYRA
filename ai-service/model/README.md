# ELYRA Trained CNN Model Integration Point

Place your exported trained CNN artifact from `Emotion_Recognition_CNN (1).ipynb` into this directory (`ai-service/model/`).

## Supported Exported Formats (from your notebook)
The ELYRA Python AI Service automatically checks this directory in priority order:
1. `emotion_custom_cnn.keras` (Preferred native Keras 3 format — exported in Cell 28)
2. `emotion_custom_cnn.h5` (Legacy HDF5 full model — exported in Cell 33)
3. `emotion_custom_cnn.weights.h5` (Keras 3 weights file — exported in Cell 36)
4. `emotion_custom_cnn_weights.npz` (NumPy compressed 32-array weights — exported in Cell 41)

## SHA-256 Integrity Verification
Once you place your trained model file here, generate its SHA-256 checksum and save it either in:
- `ai-service/model/model_checksum.sha256` (single line with the 64-char hex digest, or `<digest>  <filename>`), OR
- Environment variable `ELYRA_MODEL_SHA256=<64-char-hex-digest>`

Generate on Windows PowerShell:
```powershell
(Get-FileHash .\ai-service\model\emotion_custom_cnn.keras -Algorithm SHA256).Hash.ToLower() | Out-File -Encoding ascii -NoNewline .\ai-service\model\model_checksum.sha256
```

If `ELYRA_MODEL_SHA256` or `model_checksum.sha256` is present and does not match the model file on disk, ELYRA **refuses to start inference** and reports an integrity failure.
If no trained weights file is present in this folder, ELYRA **never fabricates predictions** and reports `WEIGHTS_MISSING` (`HTTP 503`).

