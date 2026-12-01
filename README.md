# CodeSlay

**CodeSlay** is an AI full-stack developer workspace in the browser powered by WebContainers, multi-provider LLM routing, AST-backed visual editing (`data-cs-oid`), and dual server-side Whisper voice prompting.

## Features

- **In-Browser Full-Stack Runtime**: Run Node.js, Vite, and full-stack apps directly inside WebContainers with live preview and terminal support.
- **Visual Select-to-Edit Overlay**: Click any element in the live preview to edit text, Tailwind classes, spacing, typography, border radius, or images, queue up to 5 edits, and apply deterministic AST patches at zero LLM token cost (with compact micro-diff LLM fallback for structural edits).
- **22+ LLM Providers**: Configure OpenAI, Anthropic, Google, Groq, OpenRouter, DeepSeek, Ollama, LM Studio, and more via UI cookies or environment variables.
- **Dual Server-Side Whisper Voice Input**: Record clean audio directly in the composer (`MediaRecorder`), transcribing via Groq Cloud `whisper-large-v3-turbo` or self-hosted server-side Whisper (`faster-whisper` / local ONNX fallback).

## Quick Start

### Prerequisites

- **Node.js** >= 22.12.0
- **pnpm** >= 9.15.9

### 1. Clone & Install

```bash
git clone https://github.com/manafkemo/CodeSlay.git
cd CodeSlay
pnpm install
```

### 2. Run the Development Server

```bash
pnpm run dev
```

### 3. Build for Production

```bash
pnpm run build
pnpm run start
```
