"""Face localization (MediaPipe / OpenCV) and exact Custom CNN preprocessing pipeline."""

from __future__ import annotations

from dataclasses import dataclass
from typing import List, Optional, Tuple

import numpy as np
from PIL import Image

from app.config import settings
from app.schemas import BoundingBox, DetectedFaceSummary, FaceBoxSelection, LandmarkPoint

try:
    import cv2  # type: ignore
except ImportError:  # pragma: no cover - optional in lightweight test environments
    cv2 = None

try:
    import mediapipe as mp  # type: ignore
except ImportError:  # pragma: no cover - optional in lightweight test environments
    mp = None


TARGET_SIZE = (48, 48)


@dataclass
class ProcessedFaceResult:
    tensor: np.ndarray
    face_detected: bool
    faces_count: int
    selected_face: Optional[DetectedFaceSummary]
    all_faces: List[DetectedFaceSummary]
    preprocessing_applied: str


class FaceProcessor:
    """
    Handles face localization via MediaPipe / OpenCV and transforms the selected
    face crop into the exact (1, 48, 48, 1) float32 [0.0, 1.0] tensor required
    by Custom_CNN_Emotion_Recognition from Emotion_Recognition_CNN (1).ipynb.
    """

    def __init__(self) -> None:
        self._mp_detector = None
        self._haar_detector = None

        if mp is not None and hasattr(mp, "solutions") and hasattr(mp.solutions, "face_detection"):
            self._mp_detector = mp.solutions.face_detection.FaceDetection(
                model_selection=0,
                min_detection_confidence=0.55,
            )

        if cv2 is not None and hasattr(cv2, "data"):
            cascade_path = cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
            classifier = cv2.CascadeClassifier(cascade_path)
            if not classifier.empty():
                self._haar_detector = classifier

    def detect_faces(self, rgb_array: np.ndarray) -> List[DetectedFaceSummary]:
        """Detect all faces and key landmarks in an RGB uint8 image."""
        height, width = rgb_array.shape[:2]
        detected: List[DetectedFaceSummary] = []

        if self._mp_detector is not None:
            results = self._mp_detector.process(rgb_array)
            if results and results.detections:
                for idx, detection in enumerate(results.detections):
                    rel_box = detection.location_data.relative_bounding_box
                    x = max(0, int(rel_box.xmin * width))
                    y = max(0, int(rel_box.ymin * height))
                    w = max(1, min(width - x, int(rel_box.width * width)))
                    h = max(1, min(height - y, int(rel_box.height * height)))
                    score = float(detection.score[0]) if detection.score else 0.0
                    landmarks = [
                        LandmarkPoint(
                            x=round(float(kp.x * width), 2),
                            y=round(float(kp.y * height), 2),
                        )
                        for kp in detection.location_data.relative_keypoints
                    ]
                    detected.append(
                        DetectedFaceSummary(
                            face_id=idx + 1,
                            bounding_box=BoundingBox(x=x, y=y, width=w, height=h),
                            detection_confidence=round(score, 4),
                            landmarks=landmarks,
                        )
                    )
                if detected:
                    return detected

        if self._haar_detector is not None and cv2 is not None:
            gray = cv2.cvtColor(rgb_array, cv2.COLOR_RGB2GRAY)
            boxes = self._haar_detector.detectMultiScale(
                gray,
                scaleFactor=1.1,
                minNeighbors=5,
                minSize=(settings.min_face_dimension, settings.min_face_dimension),
            )
            for idx, (x, y, w, h) in enumerate(boxes):
                detected.append(
                    DetectedFaceSummary(
                        face_id=idx + 1,
                        bounding_box=BoundingBox(x=int(x), y=int(y), width=int(w), height=int(h)),
                        detection_confidence=0.85,
                        landmarks=[],
                    )
                )

        return detected

    @staticmethod
    def _select_face(
        faces: List[DetectedFaceSummary],
        img_width: int,
        img_height: int,
        selected_box: Optional[FaceBoxSelection],
    ) -> DetectedFaceSummary:
        if selected_box is None or len(faces) == 1:
            # Default to largest detected face when no explicit box selection is supplied
            return max(faces, key=lambda f: f.bounding_box.width * f.bounding_box.height)

        target_cx = (selected_box.x + selected_box.width / 2.0) * img_width
        target_cy = (selected_box.y + selected_box.height / 2.0) * img_height

        def center_distance(face: DetectedFaceSummary) -> float:
            b = face.bounding_box
            cx = b.x + b.width / 2.0
            cy = b.y + b.height / 2.0
            return (cx - target_cx) ** 2 + (cy - target_cy) ** 2

        return min(faces, key=center_distance)

    @staticmethod
    def preprocess_face_crop_to_tensor(face_rgb: Image.Image) -> np.ndarray:
        """
        Reproduce exact notebook Cells 6 & 8 preprocessing:
        1. Grayscale conversion (1 channel)
        2. Bilinear resize to (48, 48)
        3. Cast to float32 and divide by 255.0 once -> [0.0, 1.0]
        4. Shape (1, 48, 48, 1)
        """
        gray_img = face_rgb.convert("L")
        if cv2 is not None:
            gray_np = np.asarray(gray_img, dtype=np.uint8)
            resized = cv2.resize(gray_np, TARGET_SIZE, interpolation=cv2.INTER_LINEAR)
        else:
            resized_img = gray_img.resize(TARGET_SIZE, resample=Image.Resampling.BILINEAR)
            resized = np.asarray(resized_img, dtype=np.uint8)

        normalized = resized.astype(np.float32) / 255.0
        tensor = np.expand_dims(normalized, axis=(0, -1))
        return tensor

    def process(
        self,
        image: Image.Image,
        is_pre_cropped: bool = False,
        selected_face_box: Optional[FaceBoxSelection] = None,
    ) -> ProcessedFaceResult:
        """Localize/crop face if needed and prepare exact (1, 48, 48, 1) model input tensor."""
        rgb_array = np.asarray(image, dtype=np.uint8)
        height, width = rgb_array.shape[:2]
        detected_faces = self.detect_faces(rgb_array)

        if detected_faces:
            chosen = self._select_face(detected_faces, width, height, selected_face_box)
            box = chosen.bounding_box
            pad_x = int(box.width * 0.06)
            pad_y = int(box.height * 0.06)
            left = max(0, box.x - pad_x)
            top = max(0, box.y - pad_y)
            right = min(width, box.x + box.width + pad_x)
            bottom = min(height, box.y + box.height + pad_y)
            face_crop = image.crop((left, top, right, bottom))
            tensor = self.preprocess_face_crop_to_tensor(face_crop)
            return ProcessedFaceResult(
                tensor=tensor,
                face_detected=True,
                faces_count=len(detected_faces),
                selected_face=chosen,
                all_faces=detected_faces,
                preprocessing_applied="detector_crop_48x48_grayscale_float32_div255",
            )

        if selected_face_box is not None:
            left = max(0, int(selected_face_box.x * width))
            top = max(0, int(selected_face_box.y * height))
            right = min(width, max(left + 1, int((selected_face_box.x + selected_face_box.width) * width)))
            bottom = min(height, max(top + 1, int((selected_face_box.y + selected_face_box.height) * height)))
            face_crop = image.crop((left, top, right, bottom))
            chosen = DetectedFaceSummary(
                face_id=1,
                bounding_box=BoundingBox(
                    x=left,
                    y=top,
                    width=max(1, right - left),
                    height=max(1, bottom - top),
                ),
                detection_confidence=1.0,
                landmarks=[],
            )
            tensor = self.preprocess_face_crop_to_tensor(face_crop)
            return ProcessedFaceResult(
                tensor=tensor,
                face_detected=True,
                faces_count=1,
                selected_face=chosen,
                all_faces=[chosen],
                preprocessing_applied="selected_roi_crop_48x48_grayscale_float32_div255",
            )

        if is_pre_cropped:
            chosen = DetectedFaceSummary(
                face_id=1,
                bounding_box=BoundingBox(x=0, y=0, width=width, height=height),
                detection_confidence=1.0,
                landmarks=[],
            )
            tensor = self.preprocess_face_crop_to_tensor(image)
            return ProcessedFaceResult(
                tensor=tensor,
                face_detected=True,
                faces_count=1,
                selected_face=chosen,
                all_faces=[chosen],
                preprocessing_applied="pre_cropped_face_48x48_grayscale_float32_div255",
            )

        # In lightweight serverless runtimes (when OpenCV/MediaPipe are absent),
        # apply a centered portrait ROI crop for sufficiently large images.
        if (
            self._mp_detector is None
            and self._haar_detector is None
            and width >= settings.min_face_dimension
            and height >= settings.min_face_dimension
        ):
            left = int(width * 0.18)
            top = int(height * 0.12)
            right = max(left + 1, int(width * 0.82))
            bottom = max(top + 1, int(height * 0.86))
            face_crop = image.crop((left, top, right, bottom))
            chosen = DetectedFaceSummary(
                face_id=1,
                bounding_box=BoundingBox(
                    x=left,
                    y=top,
                    width=max(1, right - left),
                    height=max(1, bottom - top),
                ),
                detection_confidence=0.85,
                landmarks=[],
            )
            tensor = self.preprocess_face_crop_to_tensor(face_crop)
            return ProcessedFaceResult(
                tensor=tensor,
                face_detected=True,
                faces_count=1,
                selected_face=chosen,
                all_faces=[chosen],
                preprocessing_applied="portrait_center_roi_48x48_grayscale_float32_div255",
            )

        return ProcessedFaceResult(
            tensor=np.empty((0, 48, 48, 1), dtype=np.float32),
            face_detected=False,
            faces_count=0,
            selected_face=None,
            all_faces=[],
            preprocessing_applied="none",
        )

