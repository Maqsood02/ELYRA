"""Security utilities: internal API auth, SHA-256 checksum verification, payload validation."""

from __future__ import annotations

import base64
import hashlib
import hmac
import io
from pathlib import Path
from typing import Optional, Tuple

from fastapi import Header, HTTPException, status
from PIL import Image, UnidentifiedImageError

from app.config import settings

ALLOWED_IMAGE_FORMATS = {"JPEG", "PNG", "WEBP"}


def compute_file_sha256(file_path: Path) -> str:
    """Compute SHA-256 hex digest of a file using streaming 1MB chunks."""
    digest = hashlib.sha256()
    with file_path.open("rb") as handle:
        while chunk := handle.read(1024 * 1024):
            digest.update(chunk)
    return digest.hexdigest().lower()


def resolve_expected_sha256(model_dir: Path, env_sha256: Optional[str]) -> Optional[str]:
    """Read expected SHA-256 digest from env var or checksum file if configured."""
    if env_sha256 and env_sha256.strip():
        return env_sha256.strip().lower()

    checksum_file = model_dir / "model_checksum.sha256"
    if checksum_file.is_file():
        content = checksum_file.read_text(encoding="utf-8").strip()
        if content:
            return content.split()[0].strip().lower()
    return None


def verify_model_integrity(model_path: Path, expected_sha256: Optional[str]) -> Tuple[str, bool, str]:
    """
    Compute actual SHA-256 checksum and compare against expected digest if configured.

    Returns:
        (actual_sha256, verified, status_message)
    """
    actual_sha256 = compute_file_sha256(model_path)
    if expected_sha256 is None:
        return (
            actual_sha256,
            True,
            "Checksum computed; no pinned expected SHA-256 configured (set ELYRA_AI_EXPECTED_MODEL_SHA256 or model_checksum.sha256 to enforce strict pinning).",
        )

    matched = hmac.compare_digest(actual_sha256, expected_sha256.lower())
    if not matched:
        return (
            actual_sha256,
            False,
            f"SHA-256 integrity mismatch: expected {expected_sha256.lower()}, got {actual_sha256}",
        )
    return actual_sha256, True, "SHA-256 integrity verified against pinned digest."


def require_internal_service_token(
    x_internal_service_token: Optional[str] = Header(default=None, alias="X-Internal-Service-Token"),
) -> None:
    """Enforce internal service-to-service authentication via constant-time token comparison."""
    expected = settings.internal_service_token
    if not expected:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Internal service authentication is misconfigured.",
        )
    if not x_internal_service_token or not hmac.compare_digest(x_internal_service_token, expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unauthorized internal service request.",
        )


def decode_and_validate_image(image_payload: str) -> Image.Image:
    """
    Validate base64/data-URI encoded image bytes, enforce size/format/dimension bounds,
    and strip potentially dangerous EXIF/metadata by decoding cleanly with Pillow.
    """
    if not image_payload or not isinstance(image_payload, str):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Image payload is required.",
        )

    encoded = image_payload.strip()
    if encoded.startswith("data:"):
        if ";base64," not in encoded:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Unsupported image data URI encoding.",
            )
        header_part, encoded = encoded.split(";base64,", 1)
        mime = header_part[5:].lower()
        if mime not in {"image/jpeg", "image/jpg", "image/png", "image/webp"}:
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail=f"Unsupported image MIME type: {mime}",
            )

    # Guard base64 length before decoding into memory
    max_b64_len = ((settings.max_image_bytes + 2) // 3) * 4 + 64
    if len(encoded) > max_b64_len:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Image payload exceeds {settings.max_image_bytes} bytes limit.",
        )

    try:
        raw_bytes = base64.b64decode(encoded, validate=True)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid base64 image encoding.",
        ) from exc

    if len(raw_bytes) == 0 or len(raw_bytes) > settings.max_image_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Decoded image size is empty or exceeds maximum allowed size.",
        )

    try:
        with Image.open(io.BytesIO(raw_bytes)) as img:
            if img.format not in ALLOWED_IMAGE_FORMATS:
                raise HTTPException(
                    status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                    detail="Only JPEG, PNG, and WEBP image formats are permitted.",
                )
            width, height = img.size
            if (
                width < settings.min_face_dimension
                or height < settings.min_face_dimension
                or width > settings.max_image_dimension
                or height > settings.max_image_dimension
            ):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Image dimensions ({width}x{height}) outside allowed bounds.",
                )
            img.load()
            return img.convert("RGB")
    except HTTPException:
        raise
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded payload is not a valid image.",
        ) from exc

