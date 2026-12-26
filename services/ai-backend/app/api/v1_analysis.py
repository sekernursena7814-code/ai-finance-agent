from __future__ import annotations

import hashlib
import json
import uuid
from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel

from app.config import settings
from app.db.database import get_db
from app.schemas.analysis import AnalysisCreateRequest, AnalysisResultPayload, ClarificationRequest
from app.security.auth import get_current_user
from app.security.rate_limit import rate_limiter
from app.workflows.finance_graph import run_finance_pipeline

router = APIRouter(prefix="/api/v1", tags=["analysis"])


def _persist_result(db, job_id: str, user_id: str, result: AnalysisResultPayload) -> None:
    db.execute(
        "UPDATE analysis_jobs SET status = ?, result_json = ?, completed_at = datetime('now') WHERE id = ? AND user_id = ?",
        (result.status, result.model_dump_json(), job_id, user_id),
    )
    for trace in result.agent_traces:
        db.execute(
            "INSERT INTO agent_runs (id, job_id, user_id, agent_name, model_provider, model_id, status, latency_ms) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (
                str(uuid.uuid4()),
                job_id,
                user_id,
                trace.agent_name,
                trace.model_provider,
                trace.model_id,
                trace.status,
                trace.latency_ms,
            ),
        )
    for rec in result.recommendations:
        db.execute(
            "INSERT OR REPLACE INTO recommendations (id, job_id, user_id, title, rationale, action_text, estimated_impact_minor, priority, difficulty, user_decision) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                rec.id,
                job_id,
                user_id,
                rec.title,
                rec.rationale,
                rec.action_text,
                rec.estimated_impact_minor,
                rec.priority,
                rec.difficulty,
                rec.user_decision,
            ),
        )
    db.commit()


@router.post("/analysis", response_model=AnalysisResultPayload, status_code=status.HTTP_201_CREATED)
def start_analysis(
    payload: AnalysisCreateRequest,
    request: Request,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    uid = current_user["id"]
    rate_limiter.check(f"analysis:{uid}", settings.rate_limit_analysis_per_hour, 3600)

    if len(payload.text) > settings.max_analysis_text_length:
        raise HTTPException(status_code=400, detail="Girilen metin izin verilen maksimum uzunluğu aşıyor.")

    job_id = str(uuid.uuid4())
    raw_hash = hashlib.sha256(payload.text.encode("utf-8")).hexdigest()[:32]
    p_start = payload.period.start if payload.period else None
    p_end = payload.period.end if payload.period else None

    db.execute(
        "INSERT INTO analysis_jobs (id, user_id, status, input_type, period_start, period_end, currency, raw_text_hash, started_at) "
        "VALUES (?, ?, 'running', 'free_text', ?, ?, ?, ?, datetime('now'))",
        (job_id, uid, p_start, p_end, payload.currency, raw_hash),
    )
    db.commit()

    month = datetime.now(timezone.utc).strftime("%Y-%m")
    budget_rows = db.execute(
        "SELECT category_slug, limit_minor FROM budgets WHERE user_id = ? AND period_month = ?",
        (uid, month),
    ).fetchall()
    budgets_map = {r["category_slug"]: int(r["limit_minor"]) for r in budget_rows}

    result = run_finance_pipeline(
        job_id=job_id,
        raw_text=payload.text,
        currency=payload.currency,
        budgets_by_category=budgets_map,
        provider_name=payload.provider,
    )
    _persist_result(db, job_id, uid, result)

    if payload.save_extracted_transactions and result.extracted_items:
        _save_items_for_user(db, uid, result)

    return result


def _save_items_for_user(db, user_id: str, result: AnalysisResultPayload) -> int:
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    saved = 0
    for item in result.extracted_items:
        cat = db.execute("SELECT slug FROM categories WHERE slug = ?", (item.category_slug,)).fetchone()
        cat_slug = item.category_slug if cat else "other"
        db.execute(
            "INSERT INTO transactions (id, user_id, category_slug, type, description, amount_minor, currency, occurred_at, is_approximate, source) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'ai_extraction')",
            (
                str(uuid.uuid4()),
                user_id,
                cat_slug,
                item.type,
                item.description[:240],
                item.amount_minor,
                item.currency,
                item.occurred_at or today,
                int(item.is_approximate),
            ),
        )
        saved += 1
    db.commit()
    return saved


@router.get("/analysis")
def list_analyses(current_user: dict = Depends(get_current_user), db=Depends(get_db)):
    rows = db.execute(
        "SELECT id, status, currency, period_start, period_end, created_at, completed_at, result_json "
        "FROM analysis_jobs WHERE user_id = ? ORDER BY created_at DESC LIMIT 50",
        (current_user["id"],),
    ).fetchall()
    out = []
    for r in rows:
        summary = ""
        if r["result_json"]:
            try:
                summary = json.loads(r["result_json"]).get("executive_summary", "")
            except Exception:
                pass
        out.append(
            {
                "job_id": r["id"],
                "status": r["status"],
                "currency": r["currency"],
                "period_start": r["period_start"],
                "period_end": r["period_end"],
                "created_at": r["created_at"],
                "completed_at": r["completed_at"],
                "executive_summary": summary,
            }
        )
    return out


@router.get("/analysis/{job_id}", response_model=AnalysisResultPayload)
def get_analysis(job_id: str, current_user: dict = Depends(get_current_user), db=Depends(get_db)):
    row = db.execute(
        "SELECT status, currency, result_json FROM analysis_jobs WHERE id = ? AND user_id = ?",
        (job_id, current_user["id"]),
    ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Analiz kaydı bulunamadı.")
    if not row["result_json"]:
        return AnalysisResultPayload(job_id=job_id, status=row["status"], currency=row["currency"])
    return AnalysisResultPayload.model_validate_json(row["result_json"])


@router.post("/analysis/{job_id}/clarifications", response_model=AnalysisResultPayload)
def submit_clarification(
    job_id: str,
    payload: ClarificationRequest,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    uid = current_user["id"]
    row = db.execute(
        "SELECT currency FROM analysis_jobs WHERE id = ? AND user_id = ?",
        (job_id, uid),
    ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Analiz kaydı bulunamadı.")

    combined_text = payload.additional_text.strip()
    if payload.answers:
        combined_text = (combined_text + " " + " ".join(payload.answers.values())).strip()
    if not combined_text:
        raise HTTPException(status_code=400, detail="Lütfen açıklama metni giriniz.")

    result = run_finance_pipeline(job_id=job_id, raw_text=combined_text, currency=row["currency"])
    _persist_result(db, job_id, uid, result)
    return result


@router.post("/analysis/{job_id}/save-transactions")
def save_extracted_transactions(
    job_id: str,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    uid = current_user["id"]
    row = db.execute(
        "SELECT result_json FROM analysis_jobs WHERE id = ? AND user_id = ?",
        (job_id, uid),
    ).fetchone()
    if not row or not row["result_json"]:
        raise HTTPException(status_code=404, detail="Kaydedilecek analiz sonucu bulunamadı.")
    result = AnalysisResultPayload.model_validate_json(row["result_json"])
    saved = _save_items_for_user(db, uid, result)
    return {"saved_count": saved, "message": f"{saved} işlem hesabınıza kaydedildi."}


@router.post("/analysis/{job_id}/cancel")
def cancel_analysis(
    job_id: str,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    cur = db.execute(
        "UPDATE analysis_jobs SET status = 'cancelled' WHERE id = ? AND user_id = ?",
        (job_id, current_user["id"]),
    )
    db.commit()
    if cur.rowcount == 0:
        raise HTTPException(status_code=404, detail="Analiz kaydı bulunamadı.")
    return {"job_id": job_id, "status": "cancelled"}


class RecommendationDecision(BaseModel):
    decision: Literal["accepted", "rejected", "deferred"]


@router.patch("/recommendations/{rec_id}")
def decide_recommendation(
    rec_id: str,
    payload: RecommendationDecision,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    cur = db.execute(
        "UPDATE recommendations SET user_decision = ? WHERE id = ? AND user_id = ?",
        (payload.decision, rec_id, current_user["id"]),
    )
    db.commit()
    if cur.rowcount == 0:
        raise HTTPException(status_code=404, detail="Öneri bulunamadı.")
    return {"id": rec_id, "user_decision": payload.decision}
