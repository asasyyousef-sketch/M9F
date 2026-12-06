"""
Local CPU Speech-to-Text Microservice (Windows 11 / CPU)
Model: NVIDIA Parakeet TDT 0.6B v3 (ONNX INT8 via onnx-asr[cpu,hub])
Privacy: Zero audio retention, zero transcript logging.
"""

from __future__ import annotations

import hmac
import logging
import os
import shutil
import subprocess
import tempfile
import threading
import time
import wave
from contextlib import asynccontextmanager
from typing import Any, Optional

import anyio
import numpy as np
import onnxruntime as ort
import onnx_asr
from fastapi import FastAPI, File, Header, HTTPException, Request, UploadFile
from fastapi.responses import JSONResponse

# Configure quiet logger that never emits transcribed text or secrets
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [ASR] %(levelname)s %(message)s",
)
logger = logging.getLogger("parakeet-asr")

MODEL_NAME = os.getenv("ASR_MODEL_NAME", "nemo-parakeet-tdt-0.6b-v3").strip() or "nemo-parakeet-tdt-0.6b-v3"
QUANTIZATION = os.getenv("ASR_QUANTIZATION", "int8").strip() or "int8"
CPU_THREADS = max(1, min(16, int(os.getenv("ASR_THREADS", "4"))))
MAX_UPLOAD_BYTES = int(os.getenv("ASR_MAX_UPLOAD_BYTES", str(10 * 1024 * 1024)))
MIN_DURATION_SEC = float(os.getenv("ASR_MIN_DURATION_SEC", "0.2"))
MAX_DURATION_SEC = float(os.getenv("ASR_MAX_DURATION_SEC", "35.0"))
ASR_SHARED_SECRET = os.getenv("ASR_SHARED_SECRET", "").strip()

# Enforce deterministic CPU thread counts on Intel hybrid CPUs (e.g., i7-1260P)
os.environ.setdefault("OMP_NUM_THREADS", str(CPU_THREADS))
os.environ.setdefault("MKL_NUM_THREADS", str(CPU_THREADS))

asr_model: Any = None
model_load_error: Optional[str] = None
model_load_time_ms: Optional[int] = None
# Process strictly one recording at a time
inference_lock = threading.Lock()


def get_process_rss_mb() -> Optional[float]:
    try:
        import psutil  # type: ignore

        rss = psutil.Process(os.getpid()).memory_info().rss
        return round(rss / (1024 * 1024), 1)
    except Exception:
        return None


def verify_service_secret(
    authorization: Optional[str],
    x_asr_service_token: Optional[str],
) -> None:
    if not ASR_SHARED_SECRET:
        return

    token = ""
    if x_asr_service_token:
        token = x_asr_service_token.strip()
    elif authorization and authorization.lower().startswith("bearer "):
        token = authorization[7:].strip()

    if not token or not hmac.compare_digest(token.encode("utf-8"), ASR_SHARED_SECRET.encode("utf-8")):
        logger.warning("Rejected ASR request: missing or mismatched ASR_SHARED_SECRET")
        raise HTTPException(
            status_code=401,
            detail="غير مصرح بالوصول إلى خدمة التعرف على الصوت (تأكد من تطابق ASR_SHARED_SECRET).",
        )


def read_wav_mono_16k_info(wav_path: str) -> tuple[bool, float, float]:
    """
    Returns (is_mono_16k_pcm16, duration_sec, rms_level).
    """
    with wave.open(wav_path, "rb") as wf:
        channels = wf.getnchannels()
        sampwidth = wf.getsampwidth()
        framerate = wf.getframerate()
        nframes = wf.getnframes()
        duration_sec = nframes / float(framerate) if framerate > 0 else 0.0
        is_valid_format = channels == 1 and sampwidth == 2 and framerate == 16000
        rms = 0.0
        if is_valid_format and nframes > 0:
            raw = wf.readframes(nframes)
            samples = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
            if samples.size > 0:
                rms = float(np.sqrt(np.mean(samples * samples)))
        return is_valid_format, duration_sec, rms


def convert_to_mono_16k_wav(src_path: str, dst_path: str) -> None:
    ffmpeg_bin = shutil.which("ffmpeg")
    if not ffmpeg_bin:
        raise HTTPException(
            status_code=500,
            detail="تعذر تحويل صيغة الصوت لأن ffmpeg غير مثبت على جهاز السيرفر.",
        )
    cmd = [
        ffmpeg_bin,
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-i",
        src_path,
        "-vn",
        "-ac",
        "1",
        "-ar",
        "16000",
        "-c:a",
        "pcm_s16le",
        dst_path,
    ]
    proc = subprocess.run(cmd, capture_output=True, timeout=20, check=False)
    if proc.returncode != 0 or not os.path.exists(dst_path) or os.path.getsize(dst_path) <= 44:
        raise HTTPException(
            status_code=400,
            detail="تعذر فك ترميز الملف الصوتي المرسل.",
        )


def load_parakeet_model() -> None:
    global asr_model, model_load_error, model_load_time_ms
    start = time.perf_counter()
    try:
        sess_options = ort.SessionOptions()
        sess_options.intra_op_num_threads = CPU_THREADS
        sess_options.inter_op_num_threads = 1
        sess_options.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
        sess_options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL

        logger.info(
            "Loading model=%s quantization=%s provider=CPUExecutionProvider threads=%d",
            MODEL_NAME,
            QUANTIZATION,
            CPU_THREADS,
        )
        asr_model = onnx_asr.load_model(
            model=MODEL_NAME,
            quantization=QUANTIZATION,
            providers=["CPUExecutionProvider"],
            sess_options=sess_options,
        )
        model_load_time_ms = int((time.perf_counter() - start) * 1000)
        rss_mb = get_process_rss_mb()
        logger.info(
            "Model ready in %d ms (RSS=%s MB)",
            model_load_time_ms,
            rss_mb if rss_mb is not None else "unknown",
        )
    except Exception as exc:
        model_load_error = str(exc)
        logger.error("Failed to load ASR model: %s", type(exc).__name__)
        raise


@asynccontextmanager
async def lifespan(_app: FastAPI):
    load_parakeet_model()
    yield
    logger.info("Shutting down ASR service")


app = FastAPI(
    title="Parakeet TDT 0.6B v3 CPU ASR Service",
    docs_url=None,
    redoc_url=None,
    lifespan=lifespan,
)


@app.get("/health")
async def health(
    authorization: Optional[str] = Header(default=None),
    x_asr_service_token: Optional[str] = Header(default=None),
):
    verify_service_secret(authorization, x_asr_service_token)
    if model_load_error:
        return JSONResponse(
            status_code=503,
            content={"status": "error", "model": MODEL_NAME, "detail": "فشل تحميل نموذج التعرف على الصوت."},
        )
    if asr_model is None:
        return JSONResponse(
            status_code=503,
            content={"status": "loading", "model": MODEL_NAME, "detail": "النموذج قيد التحميل..."},
        )
    return {
        "status": "busy" if inference_lock.locked() else "ok",
        "model": MODEL_NAME,
        "quantization": QUANTIZATION,
        "provider": "CPUExecutionProvider",
        "threads": CPU_THREADS,
        "loadTimeMs": model_load_time_ms,
        "rssMb": get_process_rss_mb(),
    }


def run_recognition_sync(wav_path: str) -> str:
    result = asr_model.recognize(wav_path)
    if result is None:
        return ""
    if isinstance(result, str):
        return result.strip()
    if hasattr(result, "text"):
        return str(getattr(result, "text") or "").strip()
    return str(result).strip()


@app.post("/transcribe")
async def transcribe(
    request: Request,
    file: UploadFile = File(...),
    authorization: Optional[str] = Header(default=None),
    x_asr_service_token: Optional[str] = Header(default=None),
):
    verify_service_secret(authorization, x_asr_service_token)

    if asr_model is None:
        raise HTTPException(
            status_code=503,
            detail="نموذج تحويل الصوت لا يزال قيد التحميل على الخادم، يرجى المحاولة بعد قليل.",
        )

    # Check content-length early if provided
    content_length = request.headers.get("content-length")
    if content_length and content_length.isdigit() and int(content_length) > MAX_UPLOAD_BYTES + 65536:
        raise HTTPException(status_code=413, detail="حجم التسجيل الصوتي يتجاوز الحد المسموح به.")

    # Acquire lock immediately in non-blocking mode so only one recording runs at a time
    acquired = inference_lock.acquire(blocking=False)
    if not acquired:
        raise HTTPException(
            status_code=503,
            detail="سيرفر تحويل الصوت مشغول حاليًا بمعالجة تسجيل آخر، يرجى المحاولة بعد لحظات.",
        )

    raw_tmp_path: Optional[str] = None
    wav_tmp_path: Optional[str] = None
    try:
        audio_bytes = await file.read()
        if not audio_bytes:
            raise HTTPException(status_code=400, detail="الملف الصوتي فارغ.")
        if len(audio_bytes) > MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=413, detail="حجم التسجيل الصوتي يتجاوز الحد المسموح به.")

        suffix = os.path.splitext(file.filename or "audio.wav")[1][:10] or ".bin"
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix, prefix="asr_in_") as tmp_in:
            tmp_in.write(audio_bytes)
            raw_tmp_path = tmp_in.name

        is_already_wav = False
        duration_sec = 0.0
        rms = 0.0
        try:
            is_already_wav, duration_sec, rms = read_wav_mono_16k_info(raw_tmp_path)
        except Exception:
            is_already_wav = False

        if is_already_wav:
            wav_tmp_path = raw_tmp_path
        else:
            with tempfile.NamedTemporaryFile(delete=False, suffix=".wav", prefix="asr_16k_") as tmp_wav:
                wav_tmp_path = tmp_wav.name
            await anyio.to_thread.run_sync(convert_to_mono_16k_wav, raw_tmp_path, wav_tmp_path)
            is_valid, duration_sec, rms = read_wav_mono_16k_info(wav_tmp_path)
            if not is_valid:
                raise HTTPException(status_code=400, detail="تعذر تجهيز الصوت بصيغة 16kHz أحادية.")

        if duration_sec < MIN_DURATION_SEC:
            raise HTTPException(status_code=400, detail="التسجيل قصير جداً، يرجى التحدث لفترة أطول.")
        if duration_sec > MAX_DURATION_SEC:
            raise HTTPException(status_code=400, detail="تجاوز التسجيل المدة القصوى المسموح بها (30 ثانية).")

        # Guard against pure silence before invoking ONNX model
        if rms < 0.001:
            return {"text": ""}

        t0 = time.perf_counter()
        try:
            text = await anyio.to_thread.run_sync(run_recognition_sync, wav_tmp_path)
        except Exception as exc:
            logger.exception("ASR inference error (%s)", type(exc).__name__)
            raise HTTPException(
                status_code=500,
                detail=f"تعذر تنفيذ التعرف على الصوت ({type(exc).__name__}).",
            )
        elapsed_ms = int((time.perf_counter() - t0) * 1000)
        # Never log transcript text or audio content — only numeric timing/duration
        logger.info("Transcribed audio_sec=%.2f infer_ms=%d", duration_sec, elapsed_ms)

        return {"text": text}
    finally:
        inference_lock.release()
        for p in {raw_tmp_path, wav_tmp_path}:
            if p and os.path.exists(p):
                try:
                    os.remove(p)
                except OSError:
                    pass
