import io
import os
from typing import Literal

import cloudinary
import cloudinary.uploader

AUDIO_EXTENSIONS = (".webm", ".mp3", ".wav", ".ogg", ".m4a", ".aac", ".mp4")


def _configure_cloudinary() -> None:
    cloud_name = os.getenv("CLOUDINARY_CLOUD_NAME", "").strip()
    api_key = os.getenv("CLOUDINARY_API_KEY", "").strip()
    api_secret = os.getenv("CLOUDINARY_API_SECRET", "").strip()
    if not cloud_name or not api_key or not api_secret:
        raise RuntimeError(
            "Cloudinary credentials (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET) are not configured"
        )
    cloudinary.config(
        cloud_name=cloud_name,
        api_key=api_key,
        api_secret=api_secret,
        secure=True,
    )


def _resolve_resource_type(
    folder: Literal["scales", "voice"],
    filename: str | None,
    content_type: str | None,
) -> Literal["image", "video"]:
    if folder == "voice":
        return "video"
    ctype = (content_type or "").lower()
    if ctype.startswith("audio/") or ctype.startswith("video/"):
        return "video"
    fname = (filename or "").lower()
    if fname.endswith(AUDIO_EXTENSIONS):
        return "video"
    return "image"


def upload_media(
    file_bytes: bytes,
    folder: Literal["scales", "voice"],
    filename: str | None = None,
    content_type: str | None = None,
) -> dict[str, str]:
    """Uploads a scale image or voice audio clip to Cloudinary and returns its secure URL and public ID."""
    if not file_bytes:
        raise ValueError("Uploaded file is empty")

    _configure_cloudinary()
    resource_type = _resolve_resource_type(folder, filename, content_type)
    target_folder = f"karigar-khata/{folder}"

    result = cloudinary.uploader.upload(
        io.BytesIO(file_bytes),
        folder=target_folder,
        resource_type=resource_type,
    )
    secure_url = result.get("secure_url")
    public_id = result.get("public_id")
    if not secure_url or not public_id:
        raise RuntimeError("Cloudinary upload did not return secure_url and public_id")

    return {
        "url": str(secure_url),
        "publicId": str(public_id),
    }
