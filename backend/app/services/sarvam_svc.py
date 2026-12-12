import json
import os
import re
from typing import Any, Literal

from google import genai
from google.genai import types
import httpx

SARVAM_STT_URL = "https://api.sarvam.ai/speech-to-text"
SARVAM_TTS_URL = "https://api.sarvam.ai/text-to-speech"
SUPPORTED_LANGS: tuple[Literal["en-IN", "hi-IN", "bn-IN"], ...] = (
    "en-IN",
    "hi-IN",
    "bn-IN",
)

VOICE_EXTRACT_PROMPT = """Extract structured goldsmith job-work ledger fields from the following voice transcript (which may be Bengali, Hindi, English, or code-mixed).
Return strict JSON with exactly these keys:
{
  "grossWeightGrams": <number or null>,
  "nonGoldWeightGrams": <number or null>,
  "purityFinenessPpt": <integer among 916, 750, 585, 995, 999 or null>,
  "karigarName": <string or null>,
  "dueDate": <YYYY-MM-DD string or null>,
  "weddingDate": <YYYY-MM-DD string or null>
}
Rules:
- Map 22K / 22 karat / 916 -> 916; 18K / 750 -> 750; 14K / 585 -> 585; 24K / 999 -> 999; 995 -> 995.
- Stone, nag, meenakari, lac, enamel, or pathor weight goes into nonGoldWeightGrams.
- Total / gross gold weight goes into grossWeightGrams.
- Do not invent fields not mentioned in the transcript; set missing fields to null."""


def normalize_supported_lang(code: str | None) -> Literal["en-IN", "hi-IN", "bn-IN"]:
    raw = (code or "").strip()
    if raw in SUPPORTED_LANGS:
        return raw  # type: ignore[return-value]
    lower = raw.lower()
    if lower.startswith("bn"):
        return "bn-IN"
    if lower.startswith("hi"):
        return "hi-IN"
    return "en-IN"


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


def regex_extract_draft(transcript: str) -> dict[str, Any]:
    """Deterministic fallback parser when LLM extraction is unavailable."""
    text = transcript.strip()
    lower = text.lower()

    purity_ppt: int | None = None
    if re.search(r"\b(916|22\s*k(?:arat|t)?)\b", lower):
        purity_ppt = 916
    elif re.search(r"\b(750|18\s*k(?:arat|t)?)\b", lower):
        purity_ppt = 750
    elif re.search(r"\b(585|14\s*k(?:arat|t)?)\b", lower):
        purity_ppt = 585
    elif re.search(r"\b(999|24\s*k(?:arat|t)?)\b", lower):
        purity_ppt = 999
    elif re.search(r"\b995\b", lower):
        purity_ppt = 995

    non_gold_grams: float | None = None
    stone_match = re.search(
        r"(\d+(?:\.\d+)?)\s*(?:g|gm|gms|gram|grams)?\s*(?:stone|stones|nag|nug|meenakari|lac|enamel|pathor|পাথর|नग)",
        lower,
    )
    if stone_match:
        non_gold_grams = float(stone_match.group(1))

    gross_grams: float | None = None
    for match in re.finditer(r"(\d+(?:\.\d+)?)\s*(?:g|gm|gms|gram|grams|গ্রাম|ग्राम)\b", lower):
        val = float(match.group(1))
        if non_gold_grams is not None and abs(val - non_gold_grams) < 1e-9:
            # Skip if this exact match is the stone weight span
            if stone_match and match.start(1) == stone_match.start(1):
                continue
        gross_grams = val
        break

    iso_dates = re.findall(r"\b(\d{4}-\d{2}-\d{2})\b", text)
    due_date = iso_dates[0] if len(iso_dates) >= 1 else None
    wedding_date = iso_dates[1] if len(iso_dates) >= 2 else None

    return {
        "grossWeightGrams": gross_grams,
        "nonGoldWeightGrams": non_gold_grams,
        "purityFinenessPpt": purity_ppt,
        "karigarName": None,
        "dueDate": due_date,
        "weddingDate": wedding_date,
    }


def _sanitize_extracted_fields(raw: dict[str, Any]) -> dict[str, Any]:
    def _opt_float(val: Any) -> float | None:
        if val is None or val == "":
            return None
        try:
            num = float(val)
            return num if num >= 0 else None
        except (TypeError, ValueError):
            return None

    def _opt_ppt(val: Any) -> int | None:
        if val is None or val == "":
            return None
        try:
            ppt = int(val)
            return ppt if ppt in (916, 750, 585, 995, 999) else None
        except (TypeError, ValueError):
            return None

    def _opt_str(val: Any) -> str | None:
        if not isinstance(val, str):
            return None
        cleaned = val.strip()
        return cleaned if cleaned else None

    return {
        "grossWeightGrams": _opt_float(raw.get("grossWeightGrams")),
        "nonGoldWeightGrams": _opt_float(raw.get("nonGoldWeightGrams")),
        "purityFinenessPpt": _opt_ppt(raw.get("purityFinenessPpt")),
        "karigarName": _opt_str(raw.get("karigarName")),
        "dueDate": _opt_str(raw.get("dueDate")),
        "weddingDate": _opt_str(raw.get("weddingDate")),
    }


def extract_draft_fields(transcript: str, detected_lang: str) -> dict[str, Any]:
    """Extracts structured draft ledger fields from STT transcript using Gemini with regex fallback."""
    if not transcript.strip():
        return _sanitize_extracted_fields({})

    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if api_key:
        try:
            model_name = (
                os.getenv("GEMINI_EXTRACT_MODEL", "gemini-3.5-flash-lite").strip()
                or "gemini-3.5-flash-lite"
            )
            client = genai.Client(api_key=api_key)
            resp = client.models.generate_content(
                model=model_name,
                contents=f"{VOICE_EXTRACT_PROMPT}\n\nDetected language: {detected_lang}\nTranscript: {transcript}",
                config=types.GenerateContentConfig(
                    temperature=0.0,
                    response_mime_type="application/json",
                ),
            )
            parsed = _extract_json_block(resp.text or "")
            if parsed is not None:
                return _sanitize_extracted_fields(parsed)
        except Exception:
            pass

    return _sanitize_extracted_fields(regex_extract_draft(transcript))


def transcribe_audio_sarvam(
    audio_bytes: bytes,
    filename: str = "voice.webm",
    content_type: str = "audio/webm",
) -> dict[str, str]:
    """Calls Sarvam AI saaras:v4 STT in codemix mode with automatic language detection."""
    if not audio_bytes:
        raise ValueError("Audio file is empty")

    api_key = os.getenv("SARVAM_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("SARVAM_API_KEY is not configured")

    base_content_type = (content_type or "audio/webm").split(";")[0].strip().lower() or "audio/webm"
    resp = httpx.post(
        SARVAM_STT_URL,
        headers={"api-subscription-key": api_key},
        files={"file": (filename or "voice.webm", audio_bytes, base_content_type)},
        data={
            "model": "saaras:v4",
            "mode": "codemix",
            "language_code": "unknown",
        },
        timeout=25.0,
    )
    resp.raise_for_status()
    payload = resp.json()
    transcript = str(payload.get("transcript") or "").strip()
    detected_lang = normalize_supported_lang(payload.get("language_code"))
    return {
        "transcript": transcript,
        "detectedLang": detected_lang,
    }


def parse_voice_entry(
    audio_bytes: bytes,
    filename: str = "voice.webm",
    content_type: str = "audio/webm",
) -> dict[str, Any]:
    """Transcribes audio with Sarvam saaras:v4 and extracts structured ledger draft fields."""
    stt = transcribe_audio_sarvam(audio_bytes, filename=filename, content_type=content_type)
    extracted = extract_draft_fields(stt["transcript"], stt["detectedLang"])
    return {
        "transcript": stt["transcript"],
        "detectedLang": stt["detectedLang"],
        "extracted": extracted,
    }


def synthesize_readback_sarvam(
    text: str,
    language_code: Literal["en-IN", "hi-IN", "bn-IN"] = "en-IN",
) -> dict[str, str]:
    """Synthesizes audio readback via Sarvam Bulbul TTS and returns base64 WAV audio."""
    cleaned_text = text.strip()
    if not cleaned_text:
        raise ValueError("Readback text cannot be empty")
    if len(cleaned_text) > 2500:
        cleaned_text = cleaned_text[:2500]

    api_key = os.getenv("SARVAM_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("SARVAM_API_KEY is not configured")

    lang = normalize_supported_lang(language_code)
    resp = httpx.post(
        SARVAM_TTS_URL,
        headers={
            "api-subscription-key": api_key,
            "Content-Type": "application/json",
        },
        json={
            "text": cleaned_text,
            "target_language_code": lang,
            "model": "bulbul:v3",
            "speaker": "priya",
            "output_audio_codec": "wav",
        },
        timeout=25.0,
    )
    resp.raise_for_status()
    payload = resp.json()
    audios = payload.get("audios") or []
    if not audios or not isinstance(audios, list):
        raise RuntimeError("Sarvam TTS did not return audio data")

    return {
        "audioBase64": str(audios[0]),
        "mimeType": "audio/wav",
    }
