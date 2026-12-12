from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
import json
import os
import re
from typing import Any, Literal

from google import genai
from google.genai import types
import httpx

SCALE_OCR_PROMPT = """You are reading a digital jeweller's precision weighing scale photograph.
Extract ONLY the numeric weight displayed on the digital scale LCD/LED screen in grams.
Return strict JSON with exactly these keys:
{
  "detectedGrams": <number or null if unreadable>,
  "confidence": "high" | "medium" | "low"
}
Rules:
- Do not guess if the display is obscured, blank, or unreadable; set detectedGrams to null and confidence to "low".
- Return grams as a plain decimal number (e.g., 25.04 for 25.040 g).
- Do not include units or extra text outside the JSON object."""


def grams_to_micrograms_exact(value: float | int | str) -> int:
    """Converts a decimal gram value to exact integer micrograms without float drift."""
    try:
        dec = Decimal(str(value).strip())
    except (InvalidOperation, ValueError) as exc:
        raise ValueError(f"Invalid gram value: {value}") from exc
    if dec < 0:
        raise ValueError("Scale reading cannot be negative")
    ug = (dec * Decimal("1000000")).quantize(Decimal("1"), rounding=ROUND_HALF_UP)
    return int(ug)


def _extract_json_block(text: str) -> dict[str, Any] | None:
    cleaned = text.strip()
    fence_match = re.search(r"```(?:json)?\s*([\s\S]*?)\s*```", cleaned)
    if fence_match:
        cleaned = fence_match.group(1).strip()
    try:
        parsed = json.loads(cleaned)
        return parsed if isinstance(parsed, dict) else None
    except json.JSONDecodeError:
        brace_match = re.search(r"\{[\s\S]*\}", cleaned)
        if not brace_match:
            return None
        try:
            parsed = json.loads(brace_match.group(0))
            return parsed if isinstance(parsed, dict) else None
        except json.JSONDecodeError:
            return None


def _normalize_confidence(raw: Any) -> Literal["high", "medium", "low"]:
    val = str(raw or "").strip().lower()
    if val in ("high", "medium", "low"):
        return val  # type: ignore[return-value]
    return "low"


def extract_scale_reading(image_url: str) -> dict[str, Any]:
    """Downloads a scale photo and uses Gemini Vision to extract numeric gram weight + microgram integer."""
    url = image_url.strip()
    if not (url.startswith("https://") or url.startswith("http://")):
        raise ValueError("imageUrl must be an HTTP(S) URL")

    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY is not configured")

    img_resp = httpx.get(url, timeout=15.0, follow_redirects=True)
    img_resp.raise_for_status()
    image_bytes = img_resp.content
    if not image_bytes:
        raise ValueError("Downloaded scale image is empty")

    raw_ctype = img_resp.headers.get("content-type", "image/jpeg").split(";")[0].strip().lower()
    mime_type = raw_ctype if raw_ctype.startswith("image/") else "image/jpeg"

    model_name = (
        os.getenv("GEMINI_OCR_MODEL", "gemini-3.5-flash-lite").strip()
        or "gemini-3.5-flash-lite"
    )
    client = genai.Client(api_key=api_key)
    response = client.models.generate_content(
        model=model_name,
        contents=[
            types.Part.from_bytes(data=image_bytes, mime_type=mime_type),
            SCALE_OCR_PROMPT,
        ],
        config=types.GenerateContentConfig(
            temperature=0.0,
            response_mime_type="application/json",
        ),
    )

    raw_text = response.text or ""
    parsed = _extract_json_block(raw_text) or {}
    raw_grams = parsed.get("detectedGrams")
    confidence = _normalize_confidence(parsed.get("confidence"))

    if raw_grams is None:
        return {
            "detectedGrams": None,
            "detectedUg": None,
            "confidence": "low",
        }

    try:
        detected_ug = grams_to_micrograms_exact(raw_grams)
        detected_grams = float(Decimal(detected_ug) / Decimal("1000000"))
    except ValueError:
        return {
            "detectedGrams": None,
            "detectedUg": None,
            "confidence": "low",
        }

    return {
        "detectedGrams": detected_grams,
        "detectedUg": detected_ug,
        "confidence": confidence,
    }
