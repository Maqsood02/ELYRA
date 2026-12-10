"""Pydantic request and response schemas for the ELYRA AI inference service."""

from typing import Dict, List, Optional
from pydantic import BaseModel, Field


class BoundingBox(BaseModel):
    x: int = Field(..., ge=0)
    y: int = Field(..., ge=0)
    width: int = Field(..., ge=1)
    height: int = Field(..., ge=1)


class LandmarkPoint(BaseModel):
    x: float
    y: float


class FaceBoxSelection(BaseModel):
    x: float = Field(..., ge=0.0, le=1.0, description="Normalized left coordinate [0..1]")
    y: float = Field(..., ge=0.0, le=1.0, description="Normalized top coordinate [0..1]")
    width: float = Field(..., gt=0.0, le=1.0, description="Normalized box width (0..1]")
    height: float = Field(..., gt=0.0, le=1.0, description="Normalized box height (0..1]")


class InferenceRequest(BaseModel):
    image: str = Field(..., min_length=16, description="Base64 or data-URI encoded face/frame image")
    is_pre_cropped: bool = Field(
        default=False,
        description="Set true when frontend MediaPipe FaceLandmarker already cropped the selected face ROI",
    )
    selected_face_box: Optional[FaceBoxSelection] = Field(
        default=None,
        description="Optional normalized bounding box when user selects a specific face in multi-face mode",
    )


class DetectedFaceSummary(BaseModel):
    face_id: int
    bounding_box: BoundingBox
    detection_confidence: float
    landmarks: List[LandmarkPoint] = Field(default_factory=list)


class InferenceResponse(BaseModel):
    success: bool
    modelVersion: str
    modelName: str
    predictedExpression: str
    confidence: float
    uncertain: bool
    confidenceThreshold: float
    probabilities: Dict[str, float]
    faceDetected: bool
    facesCount: int
    selectedFace: Optional[DetectedFaceSummary] = None
    allFaces: List[DetectedFaceSummary] = Field(default_factory=list)
    inferenceLatencyMs: float
    preprocessingApplied: str


class ModelStatusResponse(BaseModel):
    status: str  # READY | WEIGHTS_MISSING | INTEGRITY_FAILED | ERROR
    modelName: str
    modelVersion: str
    trainedWeightsLoaded: bool
    integrityVerified: bool
    sha256Checksum: Optional[str] = None
    artifactFilename: Optional[str] = None
    inputShape: List[int]
    emotionClasses: List[str]
    message: str

