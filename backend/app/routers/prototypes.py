
from __future__ import annotations
import asyncio, base64, binascii, json, os, re, shutil, time, urllib.error, urllib.request, uuid, zipfile
from io import BytesIO
from pathlib import Path
from xml.etree import ElementTree
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import Response
from pydantic import BaseModel, Field
from ..config import Settings, get_settings
from ..deps import get_app_settings, get_store
from ..storage import Store, new_id
from ..timeutil import iso, utcnow

router = APIRouter(prefix="/prototypes", tags=["prototypes"])
MAX_BYTES = 8 * 1024 * 1024


class PrototypeImageInput(BaseModel):
    screen_index: int = Field(ge=0, le=11)
    screen_name: str = Field(min_length=1, max_length=120)
    data_url: str = Field(min_length=40, max_length=28_000_000)


class SavePrototypeRequest(BaseModel):
    id: str | None = Field(default=None, min_length=1, max_length=40)
    plan: dict
    requirement_text: str = Field(default="", max_length=50000)
    images: list[PrototypeImageInput] = Field(default_factory=list, max_length=12)



class FigmaPushRequest(BaseModel):
    prototype_id: str = Field(min_length=1, max_length=40)
    figma_url: str = Field(min_length=20, max_length=2000)


class FigmaJobCompleteRequest(BaseModel):
    success: bool
    message: str | None = Field(default=None, max_length=1000)


class FigmaSyncBackImage(BaseModel):
    screen_index: int = Field(ge=0, le=11)
    screen_name: str = Field(min_length=1, max_length=120)
    data_url: str = Field(min_length=40, max_length=28_000_000)


class FigmaSyncBackRequest(BaseModel):
    prototype_id: str = Field(min_length=1, max_length=40)
    images: list[FigmaSyncBackImage] = Field(min_length=1, max_length=12)


MAX_PROTOTYPE_IMAGE_BYTES = 20 * 1024 * 1024
MAX_PROTOTYPE_TOTAL_IMAGE_BYTES = 80 * 1024 * 1024
_PROTOTYPE_MIME_EXT = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/webp": "webp",
}


def _prototype_asset_dir(settings: Settings, prototype_id: str) -> Path:
    if not re.fullmatch(r"prototype-[a-f0-9]{8}", prototype_id):
        raise HTTPException(400, "Invalid prototype id.")
    return (Path(settings.data_dir) / "prototypes" / prototype_id).resolve()


def _decode_prototype_image(data_url: str) -> tuple[str, bytes]:
    match = re.fullmatch(
        r"data:(image/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)",
        data_url.strip(),
    )
    if not match:
        raise HTTPException(422, "Prototype images must be PNG, JPEG or WebP data URLs.")
    mime_type, encoded = match.groups()
    try:
        raw = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise HTTPException(422, "One of the prototype images contains invalid base64 data.") from exc
    if not raw:
        raise HTTPException(422, "Empty prototype images cannot be saved.")
    if len(raw) > MAX_PROTOTYPE_IMAGE_BYTES:
        raise HTTPException(413, "Each prototype image must be 20 MB or smaller.")
    return mime_type, raw


def _prototype_summary(project: dict) -> dict:
    return {
        "id": project["id"],
        "project_name": project.get("project_name") or "Untitled prototype",
        "summary": project.get("summary") or "",
        "screen_count": project.get("screen_count", 0),
        "image_count": project.get("image_count", 0),
        "created_at": project.get("created_at"),
        "updated_at": project.get("updated_at"),
    }


async def _ensure_prototype_collection(store: Store) -> None:
    await store.ensure("prototype_projects", list)


@router.get("/saved")
async def list_saved_prototypes(store: Store = Depends(get_store)):
    await _ensure_prototype_collection(store)
    projects = await store.read(
        ["prototype_projects"],
        lambda docs: sorted(
            docs["prototype_projects"],
            key=lambda item: item.get("updated_at") or "",
            reverse=True,
        ),
    )
    return [_prototype_summary(project) for project in projects]


@router.post("/saved", status_code=status.HTTP_201_CREATED)
async def save_prototype(
    body: SavePrototypeRequest,
    store: Store = Depends(get_store),
    settings: Settings = Depends(get_app_settings),
):
    screens = body.plan.get("screens")
    if not isinstance(screens, list) or not screens:
        raise HTTPException(422, "The prototype must contain at least one screen.")

    seen_indexes: set[int] = set()
    prepared_images: list[tuple[int, str, str, bytes]] = []
    total_bytes = 0
    for image in body.images:
        if image.screen_index >= len(screens):
            raise HTTPException(422, f"Image index {image.screen_index} does not exist in this prototype.")
        if image.screen_index in seen_indexes:
            raise HTTPException(422, f"More than one image was supplied for screen {image.screen_index}.")
        screen = screens[image.screen_index]
        expected_name = str(screen.get("name") or f"Screen {image.screen_index + 1}")
        if image.screen_name.strip() != expected_name:
            raise HTTPException(422, f"Image-to-screen mismatch at index {image.screen_index}.")
        mime_type, raw = _decode_prototype_image(image.data_url)
        total_bytes += len(raw)
        if total_bytes > MAX_PROTOTYPE_TOTAL_IMAGE_BYTES:
            raise HTTPException(413, "The combined prototype images exceed the 80 MB limit.")
        prepared_images.append((image.screen_index, expected_name, mime_type, raw))
        seen_indexes.add(image.screen_index)

    await _ensure_prototype_collection(store)
    existing = None
    if body.id:
        existing = await store.read(
            ["prototype_projects"],
            lambda docs: next(
                (item for item in docs["prototype_projects"] if item.get("id") == body.id),
                None,
            ),
        )
        if existing is None:
            raise HTTPException(404, "The saved prototype was not found.")

    prototype_id = body.id or new_id("prototype")
    asset_dir = _prototype_asset_dir(settings, prototype_id)
    asset_dir.mkdir(parents=True, exist_ok=True)

    image_records: list[dict] = []
    try:
        for screen_index, screen_name, mime_type, raw in prepared_images:
            extension = _PROTOTYPE_MIME_EXT[mime_type]
            filename = f"screen_{screen_index:02d}.{extension}"
            destination = asset_dir / filename
            temporary = asset_dir / f".{filename}.{uuid.uuid4().hex}.tmp"
            temporary.write_bytes(raw)
            os.replace(temporary, destination)
            image_records.append({
                "screen_index": screen_index,
                "screen_name": screen_name,
                "file_name": filename,
                "content_type": mime_type,
                "size_bytes": len(raw),
            })

        now = iso(utcnow())
        previous_created = existing.get("created_at") if existing else now
        plan = dict(body.plan)
        plan.pop("mockup_images", None)
        metadata = {
            "id": prototype_id,
            "project_name": str(plan.get("project_name") or "Untitled prototype")[:120],
            "summary": str(plan.get("summary") or "")[:1000],
            "requirement_text": body.requirement_text,
            "screen_count": len(screens),
            "image_count": len(image_records),
            "created_at": previous_created,
            "updated_at": now,
            "plan": plan,
            "images": image_records,
        }

        def commit(docs):
            projects = docs["prototype_projects"]
            current_index = next(
                (i for i, item in enumerate(projects) if item.get("id") == prototype_id),
                None,
            )
            if current_index is None:
                projects.append(metadata)
            else:
                projects[current_index] = metadata
            return _prototype_summary(metadata)

        result = await store.run(["prototype_projects"], commit)
        keep_files = {item["file_name"] for item in image_records}
        for file_path in asset_dir.iterdir():
            if file_path.is_file() and file_path.name not in keep_files:
                file_path.unlink(missing_ok=True)
        return result
    except Exception:
        # Leave previously committed metadata intact; remove only our temporary files.
        for file_path in asset_dir.glob(".*.tmp"):
            file_path.unlink(missing_ok=True)
        raise


@router.post("/pdf")
async def export_prototype_pdf(body: SavePrototypeRequest):
    """Create a landscape PDF overview with one image page per screen and a spec appendix."""
    screens = body.plan.get("screens")
    if not isinstance(screens, list) or not screens:
        raise HTTPException(422, "The prototype must contain at least one screen.")

    image_payloads: dict[int, tuple[str, bytes]] = {}
    total_bytes = 0
    for image in body.images:
        if image.screen_index >= len(screens):
            raise HTTPException(422, f"Image index {image.screen_index} does not exist in this prototype.")
        if image.screen_index in image_payloads:
            raise HTTPException(422, f"More than one image was supplied for screen {image.screen_index}.")
        expected_name = str(screens[image.screen_index].get("name") or f"Screen {image.screen_index + 1}")
        if image.screen_name.strip() != expected_name:
            raise HTTPException(422, f"Image-to-screen mismatch at index {image.screen_index}.")
        mime_type, raw = _decode_prototype_image(image.data_url)
        total_bytes += len(raw)
        if total_bytes > MAX_PROTOTYPE_TOTAL_IMAGE_BYTES:
            raise HTTPException(413, "The combined prototype images exceed the 80 MB limit.")
        image_payloads[image.screen_index] = (mime_type, raw)

    try:
        from PIL import Image, ImageOps
        from reportlab.lib.pagesizes import A4, landscape
        from reportlab.lib.utils import ImageReader
        from reportlab.pdfgen import canvas
        from reportlab.pdfbase.pdfmetrics import stringWidth
    except ImportError as exc:
        raise HTTPException(
            503,
            "PDF export dependencies are missing. Run the project installer to install backend requirements."
        ) from exc

    pdf_buffer = BytesIO()
    page_width, page_height = landscape(A4)
    pdf = canvas.Canvas(pdf_buffer, pagesize=(page_width, page_height), pageCompression=1)
    pdf.setTitle(str(body.plan.get("project_name") or "Thought Frameworks Prototype"))
    pdf.setAuthor("Thought Frameworks")

    def safe(value: object, max_chars: int = 1800) -> str:
        text = str(value or "").replace("\r", " ").replace("\t", " ")
        # ReportLab's built-in Helvetica fonts are WinAnsi; replace unsupported glyphs cleanly.
        return text.encode("cp1252", errors="replace").decode("cp1252")[:max_chars]

    def wrapped_lines(value: object, font: str, size: float, max_width: float, max_lines: int = 40):
        text = safe(value)
        words = text.split()
        lines: list[str] = []
        current = ""
        for word in words:
            candidate = f"{current} {word}".strip()
            if current and stringWidth(candidate, font, size) > max_width:
                lines.append(current)
                current = word
                if len(lines) >= max_lines:
                    break
            else:
                current = candidate
        if current and len(lines) < max_lines:
            lines.append(current)
        if len(lines) == max_lines and words and " ".join(lines).replace(" ", "") != text.replace(" ", ""):
            if lines:
                lines[-1] = (lines[-1][: max(0, 100 - 3)] + "...") if len(lines[-1]) > 100 else lines[-1] + "..."
        return lines

    def draw_wrapped(value: object, x: float, y: float, max_width: float, font: str = "Helvetica", size: float = 10, leading: float = 14, max_lines: int = 30):
        pdf.setFont(font, size)
        lines = wrapped_lines(value, font, size, max_width, max_lines)
        for line in lines:
            pdf.drawString(x, y, line)
            y -= leading
        return y

    def new_page_header(title: str, subtitle: str = ""):
        pdf.setFillColorRGB(0.16, 0.14, 0.28)
        pdf.setFont("Helvetica-Bold", 23)
        pdf.drawString(40, page_height - 48, safe(title, 100))
        if subtitle:
            pdf.setFillColorRGB(0.42, 0.41, 0.49)
            pdf.setFont("Helvetica", 10)
            pdf.drawString(42, page_height - 68, safe(subtitle, 180))
        pdf.setStrokeColorRGB(0.87, 0.86, 0.91)
        pdf.line(40, page_height - 82, page_width - 40, page_height - 82)

    def draw_footer(page_number: int):
        pdf.setStrokeColorRGB(0.88, 0.88, 0.91)
        pdf.line(40, 28, page_width - 40, 28)
        pdf.setFillColorRGB(0.48, 0.48, 0.54)
        pdf.setFont("Helvetica", 8)
        pdf.drawString(40, 16, safe(body.plan.get("project_name") or "Thought Frameworks"))
        pdf.drawRightString(page_width - 40, 16, f"Page {page_number}")

    project_name = safe(body.plan.get("project_name") or "Untitled prototype", 140)
    summary = safe(body.plan.get("summary") or "")
    page_number = 1

    # Project overview and original requirement brief.
    new_page_header(project_name, "Prototype export · project overview")
    y = page_height - 112
    pdf.setFillColorRGB(0.18, 0.17, 0.25)
    pdf.setFont("Helvetica-Bold", 13)
    pdf.drawString(42, y, "Project summary")
    y -= 22
    y = draw_wrapped(summary or "No project summary was provided.", 42, y, page_width - 84, size=10, leading=15, max_lines=8)
    y -= 10

    design_system = body.plan.get("design_system") or {}
    if isinstance(design_system, dict) and design_system:
        pdf.setFont("Helvetica-Bold", 13)
        pdf.setFillColorRGB(0.18, 0.17, 0.25)
        pdf.drawString(42, y, "Design system")
        y -= 21
        design_pairs = [
            ("Brand", design_system.get("brand_name")),
            ("Primary color", design_system.get("primary_color")),
            ("Typography", design_system.get("typography")),
            ("Visual style", design_system.get("visual_style")),
        ]
        for label_text, value in design_pairs:
            if value:
                pdf.setFont("Helvetica-Bold", 9)
                pdf.drawString(42, y, f"{label_text}:")
                pdf.setFont("Helvetica", 9)
                pdf.drawString(130, y, safe(value, 160))
                y -= 15
        y -= 6

    if body.requirement_text:
        pdf.setFont("Helvetica-Bold", 13)
        pdf.setFillColorRGB(0.18, 0.17, 0.25)
        pdf.drawString(42, y, "Original requirements")
        y -= 20
        y = draw_wrapped(body.requirement_text, 42, y, page_width - 84, size=9, leading=12, max_lines=32)

    draw_footer(page_number)
    pdf.showPage()
    page_number += 1

    # Visual section: each screen is kept in the same order as the prototype plan.
    for index, screen in enumerate(screens):
        screen_name = safe(screen.get("name") or f"Screen {index + 1}", 140)
        purpose = safe(screen.get("purpose") or "")
        new_page_header(screen_name, f"Screen {index + 1} of {len(screens)}")
        if purpose:
            pdf.setFillColorRGB(0.38, 0.38, 0.45)
            pdf.setFont("Helvetica", 9)
            pdf.drawString(42, page_height - 103, purpose[:180])
        if index in image_payloads:
            _, raw = image_payloads[index]
            try:
                source_image = Image.open(BytesIO(raw))
                source_image = ImageOps.exif_transpose(source_image)
                source_image.load()
                if source_image.mode not in ("RGB", "RGBA"):
                    source_image = source_image.convert("RGBA" if "transparency" in source_image.info else "RGB")
                image_reader = ImageReader(source_image)
                image_w, image_h = source_image.size
                max_w = page_width - 100
                max_h = page_height - 150
                scale = min(max_w / image_w, max_h / image_h)
                draw_w, draw_h = image_w * scale, image_h * scale
                x = (page_width - draw_w) / 2
                y_img = 42 + (max_h - draw_h) / 2
                pdf.setStrokeColorRGB(0.88, 0.88, 0.91)
                pdf.roundRect(x - 1, y_img - 1, draw_w + 2, draw_h + 2, 5, stroke=1, fill=0)
                pdf.drawImage(image_reader, x, y_img, width=draw_w, height=draw_h, preserveAspectRatio=True, mask="auto")
            except Exception as exc:
                pdf.setFillColorRGB(0.65, 0.2, 0.2)
                pdf.setFont("Helvetica", 10)
                pdf.drawString(42, page_height / 2, f"Image could not be embedded: {safe(exc, 180)}")
        else:
            pdf.setFillColorRGB(0.95, 0.95, 0.97)
            pdf.roundRect(42, 80, page_width - 84, page_height - 210, 10, stroke=0, fill=1)
            pdf.setFillColorRGB(0.36, 0.36, 0.43)
            pdf.setFont("Helvetica-Bold", 14)
            pdf.drawCentredString(page_width / 2, page_height / 2 + 16, "No exported image for this screen")
            pdf.setFont("Helvetica", 9)
            pdf.drawCentredString(page_width / 2, page_height / 2 - 4, "The screen specification is included in the appendix.")
        draw_footer(page_number)
        pdf.showPage()
        page_number += 1

    # Specification appendix: preserve the structured prototype information as text.
    new_page_header("Prototype specification", "Screen-by-screen structure")
    y = page_height - 112
    for index, screen in enumerate(screens):
        screen_name = safe(screen.get("name") or f"Screen {index + 1}", 140)
        if y < 110:
            draw_footer(page_number)
            pdf.showPage()
            page_number += 1
            new_page_header("Prototype specification", f"Continued · screen {index + 1}")
            y = page_height - 112
        pdf.setFillColorRGB(0.2, 0.17, 0.34)
        pdf.setFont("Helvetica-Bold", 12)
        pdf.drawString(42, y, f"{index + 1}. {screen_name}")
        y -= 18
        purpose = screen.get("purpose")
        if purpose:
            y = draw_wrapped(purpose, 55, y, page_width - 110, size=9, leading=12, max_lines=3)
        components = screen.get("components") or []
        for component_index, component in enumerate(components[:12]):
            if y < 75:
                draw_footer(page_number)
                pdf.showPage()
                page_number += 1
                new_page_header("Prototype specification", f"Continued · {screen_name}")
                y = page_height - 112
            if not isinstance(component, dict):
                continue
            heading = component.get("title") or component.get("label") or component.get("type") or f"Component {component_index + 1}"
            kind = component.get("type") or "component"
            pdf.setFillColorRGB(0.22, 0.22, 0.29)
            pdf.setFont("Helvetica-Bold", 9)
            pdf.drawString(58, y, f"- {safe(heading, 100)} ({safe(kind, 30)})")
            y -= 13
            detail = component.get("body") or component.get("value") or ""
            if component.get("fields"):
                detail = "Fields: " + ", ".join(str(item) for item in component.get("fields", [])[:12])
            elif component.get("columns"):
                detail = "Columns: " + ", ".join(str(item) for item in component.get("columns", [])[:10])
            if detail:
                y = draw_wrapped(detail, 72, y, page_width - 130, size=8, leading=10, max_lines=3)
            y -= 4
        y -= 12

    draw_footer(page_number)
    pdf.save()

    slug = re.sub(r"[^A-Za-z0-9_-]+", "-", project_name).strip("-")[:70] or "prototype"
    return Response(
        content=pdf_buffer.getvalue(),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{slug}-prototype.pdf"'},
    )


@router.get("/saved/{prototype_id}")
async def get_saved_prototype(
    prototype_id: str,
    store: Store = Depends(get_store),
    settings: Settings = Depends(get_app_settings),
):
    await _ensure_prototype_collection(store)
    project = await store.read(
        ["prototype_projects"],
        lambda docs: next(
            (item for item in docs["prototype_projects"] if item.get("id") == prototype_id),
            None,
        ),
    )
    if project is None:
        raise HTTPException(404, "The saved prototype was not found.")

    asset_dir = _prototype_asset_dir(settings, prototype_id)
    images = []
    for item in project.get("images", []):
        filename = item.get("file_name", "")
        if not re.fullmatch(r"screen_\d{2}\.(?:png|jpg|webp)", filename):
            continue
        path = asset_dir / filename
        if not path.is_file():
            continue
        encoded = base64.b64encode(path.read_bytes()).decode("ascii")
        images.append({
            "screen_index": item["screen_index"],
            "screen_name": item["screen_name"],
            "data_url": f"data:{item['content_type']};base64,{encoded}",
        })

    return {
        **_prototype_summary(project),
        "plan": project["plan"],
        "requirement_text": project.get("requirement_text", ""),
        "images": images,
    }


@router.delete("/saved/{prototype_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_saved_prototype(
    prototype_id: str,
    store: Store = Depends(get_store),
    settings: Settings = Depends(get_app_settings),
):
    await _ensure_prototype_collection(store)

    def remove(docs):
        projects = docs["prototype_projects"]
        for index, item in enumerate(projects):
            if item.get("id") == prototype_id:
                projects.pop(index)
                return True
        return False

    deleted = await store.run(["prototype_projects"], remove)
    if not deleted:
        raise HTTPException(404, "The saved prototype was not found.")
    shutil.rmtree(_prototype_asset_dir(settings, prototype_id), ignore_errors=True)
    return None




# Local Figma bridge. Jobs live in memory because this bridge is intended for the
# user's locally running Thought Frameworks backend and an open Figma plugin.
_FIGMA_BRIDGE_JOBS: dict[str, dict] = {}
_FIGMA_BRIDGE_LOCK = asyncio.Lock()
_FIGMA_BRIDGE_LAST_SEEN = 0.0


@router.get("/figma/bridge/status")
async def figma_bridge_status():
    now = time.time()
    async with _FIGMA_BRIDGE_LOCK:
        queued = sum(1 for job in _FIGMA_BRIDGE_JOBS.values() if job.get("status") == "queued")
        active = sum(1 for job in _FIGMA_BRIDGE_JOBS.values() if job.get("status") == "in_progress")
        last_job = max(_FIGMA_BRIDGE_JOBS.values(), key=lambda item: item.get("created_at", 0), default=None)
    return {
        "connected": bool(_FIGMA_BRIDGE_LAST_SEEN and now - _FIGMA_BRIDGE_LAST_SEEN < 15),
        "queued_jobs": queued,
        "active_jobs": active,
        "last_job": ({
            "status": last_job.get("status"),
            "message": last_job.get("message"),
            "project_name": last_job.get("project_name"),
        } if last_job else None),
    }


@router.post("/figma/push")
async def queue_prototype_for_figma(
    body: FigmaPushRequest,
    store: Store = Depends(get_store),
    settings: Settings = Depends(get_app_settings),
):
    global _FIGMA_BRIDGE_LAST_SEEN
    if not re.fullmatch(r"prototype-[a-f0-9]{8}", body.prototype_id):
        raise HTTPException(400, "Invalid prototype id.")
    if not re.match(r"^https://(?:www\.)?figma\.com/design/[A-Za-z0-9]{22,128}(?:/|$)", body.figma_url.strip(), re.I):
        raise HTTPException(422, "Use a Figma Design file URL.")

    await _ensure_prototype_collection(store)
    project = await store.read(
        ["prototype_projects"],
        lambda docs: next(
            (item for item in docs["prototype_projects"] if item.get("id") == body.prototype_id),
            None,
        ),
    )
    if project is None:
        raise HTTPException(404, "Save the prototype before sending it to Figma.")

    asset_dir = _prototype_asset_dir(settings, body.prototype_id)
    prepared_screens = []
    total_prepared_bytes = 0
    for image_record in sorted(project.get("images", []), key=lambda item: item.get("screen_index", 0)):
        screen_index = int(image_record.get("screen_index", -1))
        screen_name = str(image_record.get("screen_name") or "")
        filename = str(image_record.get("file_name") or "")
        if screen_index < 0 or not re.fullmatch(r"screen_\d{2}\.(?:png|jpg|webp)", filename):
            continue
        image_path = asset_dir / filename
        if not image_path.is_file():
            continue
        try:
            from PIL import Image
            with Image.open(image_path) as source:
                source.load()
                source.thumbnail((4096, 4096), Image.Resampling.LANCZOS)
                png_buffer = BytesIO()
                if "A" in source.getbands():
                    source.convert("RGBA").save(png_buffer, format="PNG", optimize=True)
                else:
                    source.convert("RGB").save(png_buffer, format="PNG", optimize=True)
                raw = png_buffer.getvalue()
                width, height = source.size
        except Exception as exc:
            raise HTTPException(422, f"Could not prepare screen '{screen_name}' for Figma: {exc}") from exc
        if len(raw) > MAX_PROTOTYPE_IMAGE_BYTES:
            raise HTTPException(413, f"Screen '{screen_name}' is larger than the Figma bridge limit.")
        total_prepared_bytes += len(raw)
        if total_prepared_bytes > MAX_PROTOTYPE_TOTAL_IMAGE_BYTES:
            raise HTTPException(413, "The combined screen images exceed the 80 MB Figma bridge limit.")
        plan_screens = project.get("plan", {}).get("screens", [])
        if screen_index >= len(plan_screens):
            continue
        expected_name = str(plan_screens[screen_index].get("name") or f"Screen {screen_index + 1}")
        if screen_name != expected_name:
            continue
        prepared_screens.append({
            "screen_index": screen_index,
            "screen_name": screen_name,
            "width": width,
            "height": height,
            "data_url": "data:image/png;base64," + base64.b64encode(raw).decode("ascii"),
        })

    if not prepared_screens:
        raise HTTPException(422, "No valid saved screen images were found. Save the prototype images first.")

    job_id = "figma-" + uuid.uuid4().hex
    job = {
        "id": job_id,
        "status": "queued",
        "created_at": time.time(),
        "prototype_id": body.prototype_id,
        "project_name": str(project.get("project_name") or "Thought Frameworks Prototype"),
        "figma_url": body.figma_url.strip(),
        "screens": prepared_screens,
        "message": "Waiting for the Thought Frameworks Figma Bridge plugin.",
    }
    async with _FIGMA_BRIDGE_LOCK:
        _FIGMA_BRIDGE_JOBS[job_id] = job
    return {
        "job_id": job_id,
        "status": "queued",
        "project_name": job["project_name"],
        "screen_count": len(prepared_screens),
        "message": job["message"],
    }


@router.get("/figma/jobs/next")
async def get_next_figma_job():
    global _FIGMA_BRIDGE_LAST_SEEN
    now = time.time()
    async with _FIGMA_BRIDGE_LOCK:
        _FIGMA_BRIDGE_LAST_SEEN = now
        candidates = [
            job for job in _FIGMA_BRIDGE_JOBS.values()
            if job.get("status") == "queued"
            or (job.get("status") == "in_progress" and now - job.get("claimed_at", now) > 120)
        ]
        if not candidates:
            return {"job": None}
        job = min(candidates, key=lambda item: item.get("created_at", 0))
        job["status"] = "in_progress"
        job["claimed_at"] = now
        job["message"] = "The Figma plugin is placing the prototype screens."
        payload = {
            key: value for key, value in job.items()
            if key not in {"created_at", "claimed_at"}
        }
    return {"job": payload}


@router.post("/figma/jobs/{job_id}/complete")
async def complete_figma_job(job_id: str, body: FigmaJobCompleteRequest):
    async with _FIGMA_BRIDGE_LOCK:
        job = _FIGMA_BRIDGE_JOBS.get(job_id)
        if job is None:
            raise HTTPException(404, "The Figma bridge job was not found.")
        job["status"] = "completed" if body.success else "failed"
        job["message"] = body.message or ("Screens added to Figma." if body.success else "The Figma plugin could not place the screens.")
        job["finished_at"] = time.time()
        job.pop("screens", None)
        return {
            "job_id": job_id,
            "status": job["status"],
            "message": job["message"],
        }


@router.post("/figma/sync-back")
async def sync_figma_screens_back(
    body: FigmaSyncBackRequest,
    store: Store = Depends(get_store),
    settings: Settings = Depends(get_app_settings),
):
    if not re.fullmatch(r"prototype-[a-f0-9]{8}", body.prototype_id):
        raise HTTPException(400, "Invalid prototype id.")
    await _ensure_prototype_collection(store)
    project = await store.read(
        ["prototype_projects"],
        lambda docs: next(
            (item for item in docs["prototype_projects"] if item.get("id") == body.prototype_id),
            None,
        ),
    )
    if project is None:
        raise HTTPException(404, "The saved prototype was not found.")

    screens = project.get("plan", {}).get("screens", [])
    prepared: list[tuple[int, str, bytes]] = []
    seen: set[int] = set()
    total_bytes = 0
    for image in body.images:
        if image.screen_index >= len(screens):
            raise HTTPException(422, f"Screen index {image.screen_index} does not exist.")
        if image.screen_index in seen:
            raise HTTPException(422, f"Screen {image.screen_index} was included more than once.")
        expected_name = str(screens[image.screen_index].get("name") or f"Screen {image.screen_index + 1}")
        # The stable prototype-id/index suffix maps the frame. The visible Figma
        # title may be renamed without changing the database screen identity.
        mime_type, raw = _decode_prototype_image(image.data_url)
        total_bytes += len(raw)
        if total_bytes > MAX_PROTOTYPE_TOTAL_IMAGE_BYTES:
            raise HTTPException(413, "The combined edited screens exceed the 80 MB limit.")
        if mime_type != "image/png":
            try:
                from PIL import Image
                with Image.open(BytesIO(raw)) as source:
                    converted = BytesIO()
                    source.convert("RGB").save(converted, format="PNG", optimize=True)
                    raw = converted.getvalue()
            except Exception as exc:
                raise HTTPException(422, f"Could not convert edited screen '{expected_name}' to PNG: {exc}") from exc
        prepared.append((image.screen_index, expected_name, raw))
        seen.add(image.screen_index)

    asset_dir = _prototype_asset_dir(settings, body.prototype_id)
    asset_dir.mkdir(parents=True, exist_ok=True)
    current_images = {
        int(item.get("screen_index", -1)): dict(item)
        for item in project.get("images", [])
        if isinstance(item, dict)
    }
    for screen_index, screen_name, raw in prepared:
        filename = f"screen_{screen_index:02d}.png"
        destination = asset_dir / filename
        temporary = asset_dir / f".{filename}.{uuid.uuid4().hex}.tmp"
        temporary.write_bytes(raw)
        os.replace(temporary, destination)
        current_images[screen_index] = {
            "screen_index": screen_index,
            "screen_name": screen_name,
            "file_name": filename,
            "content_type": "image/png",
            "size_bytes": len(raw),
            "updated_from": "figma",
        }

    now = iso(utcnow())
    updated_records = sorted(current_images.values(), key=lambda item: item.get("screen_index", 0))

    def commit(docs):
        projects = docs["prototype_projects"]
        target = next((item for item in projects if item.get("id") == body.prototype_id), None)
        if target is None:
            raise HTTPException(404, "The saved prototype was not found.")
        target["images"] = updated_records
        target["image_count"] = len(updated_records)
        target["updated_at"] = now
        return _prototype_summary(target)

    summary = await store.run(["prototype_projects"], commit)
    kept_filenames = {item.get("file_name") for item in updated_records}
    for prior in project.get("images", []):
        prior_name = prior.get("file_name")
        if prior_name and prior_name not in kept_filenames:
            old_path = asset_dir / prior_name
            if old_path.is_file():
                old_path.unlink(missing_ok=True)
    return {
        **summary,
        "synced_screen_indexes": [item[0] for item in prepared],
        "message": f"Updated {len(prepared)} screen image(s) from Figma.",
    }



class GenerateRequest(BaseModel):
    requirement_text: str = Field(min_length=30, max_length=50000)
    style: str = "Modern professional web application"
    theme: str = "Purple & Lavender"

def _extract_text(filename: str, raw: bytes) -> str:
    ext = filename.lower().rsplit(".", 1)[-1] if "." in filename else ""
    if ext == "txt": return raw.decode("utf-8-sig", errors="replace")
    if ext == "docx":
        with zipfile.ZipFile(BytesIO(raw)) as zf: xml = ElementTree.fromstring(zf.read("word/document.xml"))
        ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
        return "\\n".join("".join(t.text or "" for t in p.findall(".//w:t", ns)) for p in xml.findall(".//w:p", ns))
    if ext == "pdf":
        try: from pypdf import PdfReader
        except ImportError as exc: raise HTTPException(503, "PDF support is not installed. Run the project installer.") from exc
        return "\\n".join(page.extract_text() or "" for page in PdfReader(BytesIO(raw)).pages)
    raise HTTPException(415, "Upload a PDF, DOCX, or TXT requirement document.")

def _fallback_plan(text: str, style: str, theme: str = "Purple & Lavender") -> dict:
    lower = text.lower()
    title = next((line.strip(" #:-\\t") for line in text.splitlines() if 4 < len(line.strip()) < 65), "Requirements Prototype")
    screens = []
    def add(name, purpose, kind, components):
        screens.append({"name": name, "purpose": purpose, "type": kind, "navigation": [], "components": components})
    if any(k in lower for k in ("food delivery", "restaurant", "menu", "cart", "checkout", "delivery")):
        add("Login", "Sign in or create an account", "form", [{"type":"text","title":"Welcome back","body":"Sign in to discover restaurants and track orders."},{"type":"form","title":"Your account","fields":["Email address","Password"]}])
        add("Restaurant List", "Discover restaurants and browse food", "list", [{"type":"text","title":"Find your next meal","body":"Search restaurants, cuisines and dishes. Explore popular places near you."},{"type":"list","title":"Popular restaurants","body":"Featured restaurants • Ratings • Delivery times • Cuisine filters"}])
        add("Restaurant Details", "Explore a restaurant menu", "detail", [{"type":"text","title":"Restaurant menu","body":"Restaurant information, ratings, delivery estimate and menu categories."},{"type":"list","title":"Popular dishes","body":"Dish photo • Description • Price • Add to cart"}])
        add("Cart", "Review selected items", "detail", [{"type":"table","title":"Your order","columns":["Item","Qty","Price"],"rows":[["Selected dish","1","₹199"],["Subtotal","","₹199"]]},{"type":"text","title":"Order summary","body":"Review quantities, apply offers and confirm delivery address."}])
        add("Checkout", "Confirm address and payment", "form", [{"type":"form","title":"Delivery details","fields":["Full name","Phone number","Delivery address"]},{"type":"form","title":"Payment","fields":["Payment method","Promo code"]}])
        add("Order Tracking", "Track order progress", "detail", [{"type":"text","title":"Order status","body":"Order placed → Restaurant preparing → Out for delivery → Delivered"},{"type":"text","title":"Delivery details","body":"Order summary, delivery address and estimated arrival."}])
    else:
        rules = [(r"\\b(login|sign in|authentication|password)\\b","Login","Sign in and authenticate users","form"),(r"\\b(register|sign up|registration|create account)\\b","Registration","Create a user account","form"),(r"\\b(dashboard|overview|analytics|summary)\\b","Dashboard","View key information","dashboard"),(r"\\b(search|browse|catalog|listing)\\b","Browse","Search and browse records","list"),(r"\\b(detail|profile|view record)\\b","Details","View an individual record","detail"),(r"\\b(cart|checkout|payment|order)\\b","Checkout","Review and submit a transaction","form"),(r"\\b(settings|preferences)\\b","Settings","Manage preferences","settings"),(r"\\b(report|history|tracking)\\b","Reports","Review history and reports","list")]
        for pattern,name,purpose,kind in rules:
            if re.search(pattern, lower):
                comps = [{"type":"form","title":name,"fields":["Name","Email address","Password"]}] if kind=="form" else ([{"type":"stat","label":"Total records","value":"128"},{"type":"stat","label":"Pending items","value":"12"},{"type":"text","title":"Recent activity","body":"Recent updates and important actions."}] if kind=="dashboard" else [{"type":"text","title":name,"body":purpose},{"type":"table","title":"Results","columns":["Name","Status","Updated"],"rows":[["Sample item","Active","Today"]]}])
                add(name,purpose,kind,comps)
        if not screens:
            add("Home","Main entry point and overview","dashboard",[{"type":"text","title":"Welcome","body":text[:650]}])
            add("Manage","Create and manage records","list",[{"type":"table","title":"Records","columns":["Name","Description","Status"],"rows":[["Sample record","Example based on requirements","Active"]]}])
        if not any(s["name"]=="Settings" for s in screens):
            add("Settings","Manage preferences","settings",[{"type":"form","title":"Preferences","fields":["Display name","Email address","Notification preferences"]}])
    screens = screens[:8]
    nav = [s["name"] for s in screens]
    for s in screens: s["navigation"] = nav
    return {
        "project_name": title[:60], "style": style,
        "summary": f"Generated a {len(screens)}-screen starter structure from the requirement text.",
        "assumptions": ["This is a heuristic starter because Gemini is not configured. Confirm screen content and workflows against your requirements."],
        "design_system": {
            "brand_name": title[:60], "logo_description": "A simple consistent wordmark and symbol",
            "primary_color": theme, "secondary_color": "Coordinated theme shade", "background_color": "Theme-matched light background",
            "surface_color": "White", "text_color": "Deep charcoal", "accent_color": "Soft lavender",
            "typography": "One modern sans-serif family", "visual_style": style,
            "corner_radius": "Consistent rounded corners", "button_style": "Consistent filled primary buttons",
            "navigation_style": "One shared navigation pattern", "icon_style": "Consistent outline icons"
        },
        "shared_entities": [], "screens": screens
    }

def _gemini_plan(text: str, style: str, theme: str, api_key: str, model: str) -> dict:
    prompt = (
        "You are a senior product designer, UX architect, and visual design-system lead. "
        "Understand the COMPLETE product and user journey before creating a connected multi-screen web app. "
        "Identify 4-8 screens when supported. Return valid JSON with project_name, summary, assumptions, "
        "design_system, shared_entities, and screens. design_system must define brand_name, logo_description, "
        "primary_color, secondary_color, background_color, surface_color, text_color, accent_color, typography, "
        "visual_style, corner_radius, button_style, navigation_style and icon_style. "
        "shared_entities must be an array of up to 8 objects with id, name, kind, description, visual_description, "
        "and price_or_status. Each screen must include name, purpose, type, navigation, previous_screen, "
        "next_screen, continuity_notes and components. Components may be stat, table, form, text or list. "
        "Define the brand and entity catalogue ONCE for the whole application. Reuse the same exact entity IDs, "
        "names, descriptions, prices, colours and visual traits wherever they recur. For transactional flows, "
        "carry the exact selected products from browse/details into cart and checkout; never invent replacements. "
        "Tracking must refer to the same order, address and status. Each screen is a distinct step in the same "
        "journey. Do not create unrelated sample businesses, users, logos or products on different screens. "
        "Max 6 components per screen, 5 table rows and 8 screens. "
        f"Visual style: {style}. Selected theme: {theme}. Requirement:\n{text[:30000]}"
    )
    body=json.dumps({"contents":[{"parts":[{"text":prompt}]}],
                     "generationConfig":{"responseMimeType":"application/json","temperature":0.15}}).encode()
    url=f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
    req=urllib.request.Request(url,data=body,headers={"Content-Type":"application/json"},method="POST")
    try:
        with urllib.request.urlopen(req,timeout=90) as response: payload=json.loads(response.read())
        plan=json.loads(payload["candidates"][0]["content"]["parts"][0]["text"])
        if not isinstance(plan.get("screens"),list) or not plan["screens"]:
            raise ValueError("The AI response did not contain screens")
        plan["screens"]=plan["screens"][:8]
        nav=[s.get("name",f"Screen {i+1}") for i,s in enumerate(plan["screens"])]
        for i, screen in enumerate(plan["screens"]):
            screen.setdefault("navigation",nav)
            screen.setdefault("previous_screen",nav[i-1] if i else "")
            screen.setdefault("next_screen",nav[i+1] if i+1 < len(nav) else "")
            screen.setdefault("continuity_notes","Keep the shared brand and recurring entities identical to the application context.")
        plan.setdefault("design_system",{
            "brand_name":plan.get("project_name","Product"),"logo_description":"Simple consistent wordmark and symbol",
            "primary_color":theme,"secondary_color":"Coordinated lighter shade","background_color":"Theme-matched light background",
            "surface_color":"White or theme-matched surface","text_color":"High-contrast dark text","accent_color":"One restrained accent",
            "typography":"One modern sans-serif family","visual_style":style,"corner_radius":"Consistent rounded corners",
            "button_style":"Consistent filled primary and outlined secondary buttons","navigation_style":"One consistent navigation pattern",
            "icon_style":"One consistent icon family"})
        plan.setdefault("shared_entities",[])
        return plan
    except (urllib.error.URLError,KeyError,ValueError,json.JSONDecodeError) as exc:
        raise HTTPException(502,f"Prototype generation failed: {str(exc)[:240]}") from exc

@router.post("/generate")
async def generate_prototype(body: GenerateRequest):
    settings=get_settings(); key=getattr(settings,"gemini_api_key",None); model=getattr(settings,"gemini_model","gemini-2.5-flash")
    if key:
        plan=await asyncio.to_thread(_gemini_plan,body.requirement_text,body.style,body.theme,key,model); plan["generation_mode"]="gemini"
    else:
        plan=_fallback_plan(body.requirement_text,body.style,body.theme); plan["generation_mode"]="starter"
        plan["notice"]="Gemini is not configured. This is a multi-screen heuristic starter, not a full AI interpretation. Configure the same working Gemini model and key used by your existing scenario service."
    screens = plan.get("screens", [])
    screen_names = [screen.get("name", f"Screen {i + 1}") for i, screen in enumerate(screens)]
    for i, screen in enumerate(screens):
        screen.setdefault("previous_screen", screen_names[i - 1] if i else "")
        screen.setdefault("next_screen", screen_names[i + 1] if i + 1 < len(screen_names) else "")
        screen.setdefault("continuity_notes", "Continue the same application journey and reuse canonical shared entities.")
    plan.setdefault("shared_entities", [])
    plan["theme"] = body.theme
    return plan

@router.post("/upload")
async def upload_requirement(file: UploadFile = File(...)):
    raw=await file.read(MAX_BYTES+1)
    if len(raw)>MAX_BYTES: raise HTTPException(413,"Requirement file exceeds the 8 MB limit.")
    text=_extract_text(file.filename or "",raw).strip()
    if len(text)<30: raise HTTPException(422,"Could not extract enough text. Check that the document contains selectable text.")
    return {"filename":file.filename,"requirement_text":text[:50000],"characters":len(text)}

class ImageRequest(BaseModel):
    # Cloudflare FLUX accepts prompts up to 2,048 characters. Keep a little headroom.
    prompt: str = Field(min_length=12,max_length=2048)

@router.post("/image")
async def generate_mockup_image(body: ImageRequest):
    """Generate one image with Cloudflare Workers AI FLUX.1 Schnell."""
    account_id = os.getenv("CLOUDFLARE_ACCOUNT_ID")
    api_token = os.getenv("CLOUDFLARE_API_TOKEN")
    if not account_id or not api_token:
        raise HTTPException(
            503,
            "Cloudflare image generation is not configured. Add CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN to backend/.env, then restart the backend."
        )

    model = "@cf/black-forest-labs/flux-1-schnell"
    endpoint = f"https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/run/{model}"
    # Enforce the provider limit even if another client calls this endpoint directly.
    prompt = body.prompt[:1900]
    payload = json.dumps({"prompt": prompt, "steps": 4}).encode()
    request = urllib.request.Request(
        endpoint,
        data=payload,
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {api_token}",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=120) as response:
            result = json.loads(response.read())
        image_b64 = (result.get("result") or {}).get("image")
        if not image_b64:
            raise ValueError("Cloudflare returned no image data.")
        # Keep the existing frontend response contract unchanged.
        return {"image_data_url": f"data:image/jpeg;base64,{image_b64}"}
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")[:600]
        raise HTTPException(exc.code, f"Cloudflare image generation error: {detail}") from exc
    except (urllib.error.URLError, KeyError, IndexError, ValueError, json.JSONDecodeError) as exc:
        raise HTTPException(502, f"Cloudflare image generation failed: {str(exc)[:240]}") from exc

