from types import SimpleNamespace
from unittest.mock import patch

from fastapi.testclient import TestClient

from main import app
from app.auth import get_current_user_id
from app.services.cloudinary_svc import _resolve_resource_type
from app.services.sarvam_svc import (
    normalize_supported_lang,
    regex_extract_draft,
    transcribe_audio_sarvam,
)
from app.services.scale_ocr_svc import extract_scale_reading, grams_to_micrograms_exact

client = TestClient(app)


def test_track_b_auth_guards():
    res_upload = client.post(
        "/api/upload",
        data={"folder": "scales"},
        files={"file": ("scale.jpg", b"fake", "image/jpeg")},
    )
    assert res_upload.status_code == 401

    res_parse = client.post(
        "/api/voice/parse",
        files={"audio": ("voice.webm", b"fake", "audio/webm")},
    )
    assert res_parse.status_code == 401

    res_readback = client.post(
        "/api/voice/readback",
        json={"text": "25.04 grams", "languageCode": "en-IN"},
    )
    assert res_readback.status_code == 401

    res_ocr = client.post(
        "/api/scale-ocr",
        json={"imageUrl": "https://res.cloudinary.com/demo/image/upload/scale.jpg"},
    )
    assert res_ocr.status_code == 401


def test_cloudinary_resource_type_resolution():
    assert _resolve_resource_type("voice", "clip.webm", "audio/webm") == "video"
    assert _resolve_resource_type("scales", "clip.mp3", "audio/mpeg") == "video"
    assert _resolve_resource_type("scales", "scale.jpg", "image/jpeg") == "image"


def test_grams_to_micrograms_exact_and_regex_parser():
    assert grams_to_micrograms_exact(25.04) == 25_040_000
    assert grams_to_micrograms_exact("0.5000") == 500_000
    assert normalize_supported_lang("bn-IN") == "bn-IN"
    assert normalize_supported_lang("hi") == "hi-IN"
    assert normalize_supported_lang("ta-IN") == "en-IN"

    parsed = regex_extract_draft(
        "Issuing 25.04 grams 22K 916 gold with 0.5 gram stone due 2026-12-20"
    )
    assert parsed["grossWeightGrams"] == 25.04
    assert parsed["nonGoldWeightGrams"] == 0.5
    assert parsed["purityFinenessPpt"] == 916
    assert parsed["dueDate"] == "2026-12-20"


def test_track_b_routes_with_mocked_services():
    app.dependency_overrides[get_current_user_id] = lambda: "user_jeweller_1"
    try:
        with patch(
            "app.routers.media_voice.upload_media",
            return_value={
                "url": "https://res.cloudinary.com/demo/video/upload/v1/voice.webm",
                "publicId": "karigar-khata/voice/abc",
            },
        ):
            r_up = client.post(
                "/api/upload",
                data={"folder": "voice"},
                files={"file": ("voice.webm", b"webm-bytes", "audio/webm")},
            )
            assert r_up.status_code == 201
            assert r_up.json()["error"] is None
            assert r_up.json()["data"]["publicId"] == "karigar-khata/voice/abc"

        with patch(
            "app.routers.media_voice.parse_voice_entry",
            return_value={
                "transcript": "Ramesh ko 25.04 gram 916 sona diya",
                "detectedLang": "hi-IN",
                "extracted": {
                    "grossWeightGrams": 25.04,
                    "nonGoldWeightGrams": 0.0,
                    "purityFinenessPpt": 916,
                    "karigarName": "Ramesh",
                    "dueDate": None,
                    "weddingDate": None,
                },
            },
        ):
            r_parse = client.post(
                "/api/voice/parse",
                files={"audio": ("voice.webm", b"webm-bytes", "audio/webm")},
            )
            assert r_parse.status_code == 200
            body = r_parse.json()
            assert body["error"] is None
            assert body["data"]["detectedLang"] == "hi-IN"
            assert body["data"]["extracted"]["grossWeightGrams"] == 25.04

        with patch(
            "app.routers.media_voice.synthesize_readback_sarvam",
            return_value={"audioBase64": "UklGRg==", "mimeType": "audio/wav"},
        ):
            r_tts = client.post(
                "/api/voice/readback",
                json={"text": "25.04 gram 22K916", "languageCode": "hi-IN"},
            )
            assert r_tts.status_code == 200
            assert r_tts.json()["data"]["mimeType"] == "audio/wav"

        with patch(
            "app.routers.media_voice.extract_scale_reading",
            return_value={
                "detectedGrams": 25.04,
                "detectedUg": 25_040_000,
                "confidence": "high",
            },
        ):
            r_ocr = client.post(
                "/api/scale-ocr",
                json={"imageUrl": "https://res.cloudinary.com/demo/image/upload/scale.jpg"},
            )
            assert r_ocr.status_code == 200
            assert r_ocr.json()["data"]["detectedUg"] == 25_040_000
    finally:
        app.dependency_overrides.clear()


def test_scale_ocr_service_mocked_gemini():
    fake_img_resp = SimpleNamespace(
        content=b"fake-jpg",
        headers={"content-type": "image/jpeg"},
        raise_for_status=lambda: None,
    )
    fake_gemini_resp = SimpleNamespace(
        text='{"detectedGrams": 24.51, "confidence": "high"}'
    )
    fake_client = SimpleNamespace(
        models=SimpleNamespace(generate_content=lambda **kwargs: fake_gemini_resp)
    )

    with (
        patch.dict("os.environ", {"GEMINI_API_KEY": "test-key"}),
        patch("app.services.scale_ocr_svc.httpx.get", return_value=fake_img_resp),
        patch("app.services.scale_ocr_svc.genai.Client", return_value=fake_client),
    ):
        result = extract_scale_reading("https://example.com/scale.jpg")
        assert result["detectedGrams"] == 24.51
        assert result["detectedUg"] == 24_510_000
        assert result["confidence"] == "high"


def test_sarvam_stt_strips_codec_suffix_from_mime_type():
    captured = {}

    def fake_post(url, **kwargs):
        captured["files"] = kwargs["files"]
        return SimpleNamespace(
            raise_for_status=lambda: None,
            json=lambda: {"transcript": "25.04 gram 916", "language_code": "en-IN"},
        )

    with (
        patch.dict("os.environ", {"SARVAM_API_KEY": "test-key"}),
        patch("app.services.sarvam_svc.httpx.post", side_effect=fake_post),
    ):
        res = transcribe_audio_sarvam(b"fake-webm", "voice.webm", "audio/webm;codecs=opus")
        assert captured["files"]["file"][2] == "audio/webm"
        assert res["transcript"] == "25.04 gram 916"


if __name__ == "__main__":
    test_track_b_auth_guards()
    test_cloudinary_resource_type_resolution()
    test_grams_to_micrograms_exact_and_regex_parser()
    test_track_b_routes_with_mocked_services()
    test_scale_ocr_service_mocked_gemini()
    test_sarvam_stt_strips_codec_suffix_from_mime_type()
    print("All Track B FastAPI & service tests passed!")
