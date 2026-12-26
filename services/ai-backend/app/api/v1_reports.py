from __future__ import annotations

import uuid
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from app.db.database import get_db
from app.reports.pdf_generator import generate_pdf_report
from app.schemas.analysis import AnalysisResultPayload
from app.security.auth import get_current_user

router = APIRouter(prefix="/api/v1/reports", tags=["reports"])


class ReportCreateRequest(BaseModel):
    job_id: str
    title: str = Field(default="Kişisel Finans Analiz Raporu", min_length=2, max_length=120)
    period_label: str = Field(default="", max_length=60)


@router.get("")
def list_reports(current_user: dict = Depends(get_current_user), db=Depends(get_db)):
    rows = db.execute(
        "SELECT id, job_id, title, period_label, created_at FROM reports WHERE user_id = ? ORDER BY created_at DESC",
        (current_user["id"],),
    ).fetchall()
    return [dict(r) for r in rows]


@router.post("", status_code=status.HTTP_201_CREATED)
def create_report(
    payload: ReportCreateRequest,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    uid = current_user["id"]
    job = db.execute(
        "SELECT result_json FROM analysis_jobs WHERE id = ? AND user_id = ?",
        (payload.job_id, uid),
    ).fetchone()
    if not job or not job["result_json"]:
        raise HTTPException(status_code=404, detail="Rapor üretmek için tamamlanmış analiz bulunamadı.")

    result = AnalysisResultPayload.model_validate_json(job["result_json"])
    report_id = str(uuid.uuid4())
    period_label = payload.period_label.strip() or datetime.now(timezone.utc).strftime("%Y-%m")
    pdf_path = generate_pdf_report(
        report_id=report_id,
        title=payload.title.strip(),
        period_label=period_label,
        result=result,
    )

    db.execute(
        "INSERT INTO reports (id, user_id, job_id, title, period_label, file_path) VALUES (?, ?, ?, ?, ?, ?)",
        (report_id, uid, payload.job_id, payload.title.strip(), period_label, str(pdf_path)),
    )
    db.commit()
    return {
        "id": report_id,
        "job_id": payload.job_id,
        "title": payload.title.strip(),
        "period_label": period_label,
        "download_url": f"/api/v1/reports/{report_id}/download",
    }


@router.get("/{report_id}/download")
def download_report(
    report_id: str,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    row = db.execute(
        "SELECT title, file_path FROM reports WHERE id = ? AND user_id = ?",
        (report_id, current_user["id"]),
    ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Rapor bulunamadı veya erişim yetkiniz yok.")
    path = Path(row["file_path"])
    if not path.exists():
        raise HTTPException(status_code=404, detail="Rapor dosyası diskte bulunamadı.")
    return FileResponse(
        path=str(path),
        media_type="application/pdf",
        filename=f"ai-finance-rapor-{report_id[:8]}.pdf",
    )


@router.delete("/{report_id}")
def delete_report(
    report_id: str,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    row = db.execute(
        "SELECT file_path FROM reports WHERE id = ? AND user_id = ?",
        (report_id, current_user["id"]),
    ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Rapor bulunamadı.")
    try:
        Path(row["file_path"]).unlink(missing_ok=True)
    except Exception:
        pass
    db.execute("DELETE FROM reports WHERE id = ? AND user_id = ?", (report_id, current_user["id"]))
    db.commit()
    return {"message": "Rapor silindi."}
