#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CACHE_DIR="${WHISPER_CACHE_DIR:-$ROOT_DIR/.cache/whisper}"
VENV_DIR="$ROOT_DIR/.cache/whisper-venv"
WHISPER_MODEL="${WHISPER_MODEL:-small}"

echo "=== CodeSlay Self-Hosted Whisper Setup ==="
mkdir -p "$CACHE_DIR"

# 1. Check ffmpeg (required for decoding audio/webm blobs in local Whisper runners)
if ! command -v ffmpeg >/dev/null 2>&1; then
  echo "[1/3] ffmpeg not found."
  if command -v apt-get >/dev/null 2>&1 && [ "${EUID:-$(id -u)}" -eq 0 ]; then
    echo "Installing ffmpeg via apt-get..."
    apt-get update && apt-get install -y ffmpeg
  elif command -v brew >/dev/null 2>&1; then
    echo "Installing ffmpeg via Homebrew..."
    brew install ffmpeg
  else
    echo "Please install ffmpeg manually (e.g. 'sudo apt-get install -y ffmpeg' or 'brew install ffmpeg') and re-run."
    exit 1
  fi
else
  echo "[1/3] ffmpeg already installed: $(command -v ffmpeg)"
fi

# 2. Create isolated virtualenv and install faster-whisper microservice dependencies
echo "[2/3] Setting up Python virtual environment in $VENV_DIR..."
if command -v uv >/dev/null 2>&1; then
  uv venv "$VENV_DIR"
  uv pip install --python "$VENV_DIR/bin/python" faster-whisper fastapi uvicorn python-multipart
else
  python3 -m venv "$VENV_DIR"
  "$VENV_DIR/bin/pip" install --upgrade pip
  "$VENV_DIR/bin/pip" install faster-whisper fastapi uvicorn python-multipart
fi

# 3. Pre-download and cache Whisper model once under ./.cache/whisper
echo "[3/3] Pre-caching faster-whisper '$WHISPER_MODEL' model to $CACHE_DIR..."
"$VENV_DIR/bin/python" - <<PY
from faster_whisper import WhisperModel
WhisperModel("$WHISPER_MODEL", device="cpu", compute_type="int8", download_root="$CACHE_DIR")
print("Cached Whisper model successfully.")
PY

echo ""
echo "Setup complete! Start the local Whisper server with:"
echo "  $VENV_DIR/bin/python $ROOT_DIR/scripts/whisper-server.py"
