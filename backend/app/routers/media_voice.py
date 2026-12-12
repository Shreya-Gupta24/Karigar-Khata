from typing import Literal

from fastapi import APIRouter, Depends, File, Form, UploadFile
from fastapi.responses import JSONResponse
import httpx
from pydantic import BaseModel, Field

from app.auth import get_current_user_id
from app.services.cloudinary_svc import upload_media
from app.services.sarvam_svc import parse_voice_entry, synthesize_readback_sarvam
from app.services.scale_ocr_svc import extract_scale_reading

router = APIRouter(prefix="/api", tags=["media-voice"])

MAX_UPLOAD_BYTES = 15 * 1024 * 1024  # 15 MB


def _ok(data: object, status_code: int = 200) -> JSONResponse:
    return JSONResponse(status_code=status_code, content={"data": data, "error": None})


def _err(message: str, status_code: int = 400) -> JSONResponse:
    return JSONResponse(status_code=status_code, content={"data": None, "error": message})


class VoiceReadbackBody(BaseModel):
    text: str = Field(min_length=1, max_length=2500)
    languageCode: Literal["bn-IN", "hi-IN", "en-IN"] = "en-IN"


class ScaleOcrBody(BaseModel):
    imageUrl: str = Field(min_length=8, max_length=2048)


@router.post("/upload")
async def post_upload_media(
    file: UploadFile = File(...),
    folder: Literal["scales", "voice"] = Form(...),
    user_id: str = Depends(get_current_user_id),
):
    """Uploads a scale photo or <=30s voice clip to Cloudinary."""
    _ = user_id  # authenticated Clerk user verified via dependency
    file_bytes = await file.read()
    if not file_bytes:
        return _err("Uploaded file is empty", status_code=400)
    if len(file_bytes) > MAX_UPLOAD_BYTES:
        return _err("Uploaded file exceeds 15 MB limit", status_code=413)

    try:
        result = upload_media(
            file_bytes=file_bytes,
            folder=folder,
            filename=file.filename,
            content_type=file.content_type,
        )
        return _ok(result, status_code=201)
    except ValueError as exc:
        return _err(str(exc), status_code=400)
    except RuntimeError as exc:
        return _err(str(exc), status_code=503)
    except Exception as exc:
        return _err(f"Media upload failed: {exc}", status_code=502)


@router.post("/voice/parse")
async def post_voice_parse(
    audio: UploadFile = File(...),
    user_id: str = Depends(get_current_user_id),
):
    """Transcribes audio via Sarvam saaras:v4 (codemix) and extracts structured draft ledger fields."""
    _ = user_id
    audio_bytes = await audio.read()
    if not audio_bytes:
        return _err("Audio file is empty", status_code=400)
    if len(audio_bytes) > MAX_UPLOAD_BYTES:
        return _err("Audio file exceeds 15 MB limit", status_code=413)

    try:
        result = parse_voice_entry(
            audio_bytes=audio_bytes,
            filename=audio.filename or "voice.webm",
            content_type=audio.content_type or "audio/webm",
        )
        return _ok(result)
    except ValueError as exc:
        return _err(str(exc), status_code=400)
    except RuntimeError as exc:
        return _err(str(exc), status_code=503)
    except httpx.HTTPStatusError as exc:
        detail = ""
        try:
            err_json = exc.response.json()
            detail = err_json.get("error", {}).get("message") or ""
        except Exception:
            detail = ""
        msg = f"Sarvam STT request failed ({exc.response.status_code})"
        if detail:
            msg = f"{msg}: {detail}"
        return _err(msg, status_code=502)
    except Exception as exc:
        return _err(f"Voice parsing failed: {exc}", status_code=502)


@router.post("/voice/readback")
def post_voice_readback(
    body: VoiceReadbackBody,
    user_id: str = Depends(get_current_user_id),
):
    """Synthesizes localized audio readback via Sarvam Bulbul TTS."""
    _ = user_id
    try:
        result = synthesize_readback_sarvam(
            text=body.text,
            language_code=body.languageCode,
        )
        return _ok(result)
    except ValueError as exc:
        return _err(str(exc), status_code=400)
    except RuntimeError as exc:
        return _err(str(exc), status_code=503)
    except httpx.HTTPStatusError as exc:
        detail = ""
        try:
            err_json = exc.response.json()
            detail = err_json.get("error", {}).get("message") or ""
        except Exception:
            detail = ""
        msg = f"Sarvam TTS request failed ({exc.response.status_code})"
        if detail:
            msg = f"{msg}: {detail}"
        return _err(msg, status_code=502)
    except Exception as exc:
        return _err(f"Voice readback failed: {exc}", status_code=502)


@router.post("/scale-ocr")
def post_scale_ocr(
    body: ScaleOcrBody,
    user_id: str = Depends(get_current_user_id),
):
    """Extracts weighing-scale gram reading and microgram integer via Gemini Vision."""
    _ = user_id
    try:
        result = extract_scale_reading(body.imageUrl)
        return _ok(result)
    except ValueError as exc:
        return _err(str(exc), status_code=400)
    except RuntimeError as exc:
        return _err(str(exc), status_code=503)
    except httpx.HTTPStatusError as exc:
        return _err(
            f"Could not fetch scale image ({exc.response.status_code})",
            status_code=400,
        )
    except Exception as exc:
        return _err(f"Scale OCR failed: {exc}", status_code=502)
