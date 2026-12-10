"""FastAPI entrypoint for the ELYRA protected internal CNN inference service."""

from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path
from typing import Optional

from fastapi import Depends, FastAPI, Header, HTTPException, Request, status

from app.config import settings
from app.schemas import InferenceRequest, InferenceResponse, ModelStatusResponse
from app.security import decode_and_validate_image, require_internal_service_token
from inference.model_loader import ARTIFACT_PRIORITY, model_registry
from inference.predictor import emotion_predictor
from preprocessing.face_processor import FaceProcessor

face_processor = FaceProcessor()


@asynccontextmanager
async def lifespan(_: FastAPI):
    model_registry.load_once()
    yield


app = FastAPI(
    title="ELYRA Internal AI Inference Service",
    version="1.0.0",
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
    lifespan=lifespan,
)


@app.get("/health", response_model=ModelStatusResponse)
def health_check() -> ModelStatusResponse:
    state = model_registry.ensure_loaded()
    return ModelStatusResponse(
        status=state.status,
        modelName=state.model_name,
        modelVersion=state.model_version,
        trainedWeightsLoaded=state.trained_weights_loaded,
        integrityVerified=state.integrity_verified,
        sha256Checksum=state.sha256_checksum,
        artifactFilename=state.artifact_filename,
        inputShape=state.input_shape,
        emotionClasses=state.emotion_classes,
        message=state.message,
    )


@app.get(
    "/internal/model/status",
    response_model=ModelStatusResponse,
    dependencies=[Depends(require_internal_service_token)],
)
def internal_model_status() -> ModelStatusResponse:
    return health_check()


@app.post(
    "/internal/model/reload",
    response_model=ModelStatusResponse,
    dependencies=[Depends(require_internal_service_token)],
)
def internal_model_reload() -> ModelStatusResponse:
    model_registry.load_once()
    return health_check()


@app.post(
    "/internal/model/upload",
    response_model=ModelStatusResponse,
    dependencies=[Depends(require_internal_service_token)],
)
async def internal_model_upload(
    request: Request,
    x_model_filename: Optional[str] = Header(default="emotion_custom_cnn.keras", alias="X-Model-Filename"),
) -> ModelStatusResponse:
    raw_name = Path((x_model_filename or "emotion_custom_cnn.keras").strip()).name
    if raw_name not in ARTIFACT_PRIORITY:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported model artifact name. Expected one of: {', '.join(ARTIFACT_PRIORITY)}.",
        )

    body = await request.body()
    if not body or len(body) > 35 * 1024 * 1024:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Model artifact size must be between 1 byte and 35 MB.",
        )

    settings.model_dir.mkdir(parents=True, exist_ok=True)
    target_path = settings.model_dir / raw_name
    had_existing = target_path.exists()
    backup_bytes = target_path.read_bytes() if had_existing else None

    try:
        target_path.write_bytes(body)
        state = model_registry.load_once()
        if state.status != "READY":
            # Reject incompatible or tampered weights cleanly without keeping invalid files
            if backup_bytes is not None:
                target_path.write_bytes(backup_bytes)
            else:
                target_path.unlink(missing_ok=True)
            model_registry.load_once()
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=state.message or "Uploaded artifact does not match Custom_CNN_Emotion_Recognition.",
            )
    except HTTPException:
        raise
    except Exception as exc:
        if backup_bytes is not None:
            target_path.write_bytes(backup_bytes)
        else:
            target_path.unlink(missing_ok=True)
        model_registry.load_once()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Failed to validate model artifact: {exc}",
        ) from exc

    return health_check()


@app.post(
    "/internal/inference/predict",
    response_model=InferenceResponse,
    dependencies=[Depends(require_internal_service_token)],
)
def predict_expression(payload: InferenceRequest) -> InferenceResponse:
    model_registry.ensure_loaded()
    image = decode_and_validate_image(payload.image)
    processed = face_processor.process(
        image=image,
        is_pre_cropped=payload.is_pre_cropped,
        selected_face_box=payload.selected_face_box,
    )
    return emotion_predictor.predict(processed)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host=settings.host, port=settings.port, reload=False)

