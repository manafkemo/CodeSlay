#!/usr/bin/env python3
"""Lightweight local Whisper microservice for CodeSlay (/api/transcribe Tier 2)."""

import os
import tempfile
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, File, Form, UploadFile
from fastapi.responses import JSONResponse
from faster_whisper import WhisperModel

MODEL_SIZE = os.environ.get("WHISPER_MODEL", "small")
CACHE_DIR = os.environ.get("WHISPER_CACHE_DIR", str(Path(__file__).resolve().parent.parent / ".cache" / "whisper"))
HOST = os.environ.get("WHISPER_HOST", "127.0.0.1")
PORT = int(os.environ.get("WHISPER_PORT", "8765"))
DEFAULT_PROMPT = (
    "Software engineering, React, TypeScript, Tailwind CSS, Supabase, APIs, "
    "Arabic and English mixed commands"
)

Path(CACHE_DIR).mkdir(parents=True, exist_ok=True)
app = FastAPI(title="CodeSlay Local Whisper Server")

_model: Optional[WhisperModel] = None


def get_model() -> WhisperModel:
    global _model
    if _model is None:
        _model = WhisperModel(
            MODEL_SIZE,
            device=os.environ.get("WHISPER_DEVICE", "cpu"),
            compute_type=os.environ.get("WHISPER_COMPUTE_TYPE", "int8"),
            download_root=CACHE_DIR,
        )
    return _model


@app.get("/health")
def health():
    return {"status": "ok", "model": f"faster-whisper-{MODEL_SIZE}", "cacheDir": CACHE_DIR}


@app.post("/transcribe")
async def transcribe(
    file: UploadFile = File(...),
    prompt: Optional[str] = Form(default=None),
    language: Optional[str] = Form(default=None),
):
    suffix = Path(file.filename or "recording.webm").suffix or ".webm"
    data = await file.read()

    if not data:
        return JSONResponse(status_code=400, content={"error": True, "message": "Empty audio file"})

    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
        tmp.write(data)
        tmp_path = tmp.name

    try:
        model = get_model()
        segments, _info = model.transcribe(
            tmp_path,
            initial_prompt=(prompt or DEFAULT_PROMPT).strip(),
            language=language.strip() if language and language.strip() else None,
            vad_filter=True,
            beam_size=5,
        )
        text = " ".join(segment.text.strip() for segment in segments if segment.text.strip()).strip()
        return {"text": text, "model": f"faster-whisper-{MODEL_SIZE}"}
    finally:
        try:
            os.unlink(tmp_path)
        except OSError:
            pass


if __name__ == "__main__":
    import uvicorn

    get_model()
    uvicorn.run(app, host=HOST, port=PORT, log_level="info")
