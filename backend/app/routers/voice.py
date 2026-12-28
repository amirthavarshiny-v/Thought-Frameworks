from __future__ import annotations

from fastapi import APIRouter, Depends, Request, UploadFile, status

from ..config import Settings
from ..deps import get_app_settings, get_store, get_transcriber
from ..models.voice import VoiceNote
from ..services import voice as svc
from ..storage import Store, new_id
from ..timeutil import iso, utcnow

router = APIRouter(tags=["voice"])
MULTIPART_OVERHEAD = 1024 * 1024


@router.post("/transcribe", response_model=VoiceNote, status_code=status.HTTP_201_CREATED)
async def upload_voice_note(
    audio: UploadFile,
    request: Request,
    store: Store = Depends(get_store),
    settings: Settings = Depends(get_app_settings),
    transcriber: svc.Transcriber = Depends(get_transcriber),
):
    ctype = svc.base_content_type(audio)
    ext = svc.validate_content_type(ctype)
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > settings.max_upload_bytes + MULTIPART_OVERHEAD:
        raise svc.PayloadTooLarge(f"Upload exceeds the {settings.max_upload_mb:g} MB limit")

    note_id = new_id("vn")
    # The client's filename is never used: the on-disk name is generated here.
    dest = settings.data_dir / "uploads" / "voice" / f"{note_id}{ext}"
    size = await svc.save_upload(audio, dest, settings.max_upload_bytes)
    try:
        transcript = await transcriber.transcribe(dest, ctype)
        note = {
            "id": note_id,
            "contentType": ctype,
            "sizeBytes": size,
            "status": "transcribed" if transcript else "stored",
            "transcript": transcript,
            "createdAt": iso(utcnow()),
        }
        await store.run(["voice_notes"], lambda d: d["voice_notes"].insert(0, note))
    except BaseException:
        dest.unlink(missing_ok=True)
        raise
    return note


@router.get("/voice-notes", response_model=list[VoiceNote])
async def list_voice_notes(store: Store = Depends(get_store)):
    return await store.read(["voice_notes"], lambda d: d["voice_notes"][:50])
