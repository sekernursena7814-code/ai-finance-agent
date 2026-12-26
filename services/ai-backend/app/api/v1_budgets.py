from __future__ import annotations

import uuid
from datetime import datetime, timezone
from decimal import ROUND_HALF_UP, Decimal

from fastapi import APIRouter, Depends, HTTPException, status

from app.db.database import get_db
from app.finance.engine import compute_finance_metrics
from app.schemas.analysis import ExtractedItem
from app.schemas.finance import (
    BudgetCreate,
    BudgetResponse,
    SavingsGoalCreate,
    SavingsGoalResponse,
    SavingsGoalUpdate,
)
from app.security.auth import get_current_user

router = APIRouter(prefix="/api/v1", tags=["budgets-goals-dashboard"])


def _pct(num: int, den: int) -> float:
    if den <= 0:
        return 0.0
    return float((Decimal(num) * Decimal(100) / Decimal(den)).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP))


@router.get("/budgets", response_model=list[BudgetResponse])
def list_budgets(
    period_month: str | None = None,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    uid = current_user["id"]
    month = period_month or datetime.now(timezone.utc).strftime("%Y-%m")
    rows = db.execute(
        "SELECT b.*, COALESCE(c.name_tr, 'Diğer') AS category_name_tr "
        "FROM budgets b LEFT JOIN categories c ON b.category_slug = c.slug "
        "WHERE b.user_id = ? AND b.period_month = ? ORDER BY b.created_at DESC",
        (uid, month),
    ).fetchall()

    results: list[BudgetResponse] = []
    for r in rows:
        spent_row = db.execute(
            "SELECT COALESCE(SUM(amount_minor), 0) AS total FROM transactions "
            "WHERE user_id = ? AND category_slug = ? AND type IN ('expense', 'debt_payment') AND substr(occurred_at, 1, 7) = ?",
            (uid, r["category_slug"], month),
        ).fetchone()
        spent = int(spent_row["total"]) if spent_row else 0
        results.append(
            BudgetResponse(
                id=r["id"],
                category_slug=r["category_slug"],
                category_name_tr=r["category_name_tr"],
                period_month=r["period_month"],
                limit_minor=r["limit_minor"],
                spent_minor=spent,
                utilization_pct=_pct(spent, r["limit_minor"]),
                currency=r["currency"],
            )
        )
    return results


@router.post("/budgets", response_model=BudgetResponse, status_code=status.HTTP_201_CREATED)
def upsert_budget(
    payload: BudgetCreate,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    uid = current_user["id"]
    cat = db.execute("SELECT slug, name_tr FROM categories WHERE slug = ?", (payload.category_slug,)).fetchone()
    if not cat:
        raise HTTPException(status_code=400, detail="Geçersiz kategori.")

    existing = db.execute(
        "SELECT id FROM budgets WHERE user_id = ? AND category_slug = ? AND period_month = ?",
        (uid, payload.category_slug, payload.period_month),
    ).fetchone()
    if existing:
        budget_id = existing["id"]
        db.execute(
            "UPDATE budgets SET limit_minor = ?, currency = ? WHERE id = ? AND user_id = ?",
            (payload.limit_minor, payload.currency, budget_id, uid),
        )
    else:
        budget_id = str(uuid.uuid4())
        db.execute(
            "INSERT INTO budgets (id, user_id, category_slug, period_month, limit_minor, currency) VALUES (?, ?, ?, ?, ?, ?)",
            (budget_id, uid, payload.category_slug, payload.period_month, payload.limit_minor, payload.currency),
        )
    db.commit()

    spent_row = db.execute(
        "SELECT COALESCE(SUM(amount_minor), 0) AS total FROM transactions "
        "WHERE user_id = ? AND category_slug = ? AND type IN ('expense', 'debt_payment') AND substr(occurred_at, 1, 7) = ?",
        (uid, payload.category_slug, payload.period_month),
    ).fetchone()
    spent = int(spent_row["total"]) if spent_row else 0
    return BudgetResponse(
        id=budget_id,
        category_slug=payload.category_slug,
        category_name_tr=cat["name_tr"],
        period_month=payload.period_month,
        limit_minor=payload.limit_minor,
        spent_minor=spent,
        utilization_pct=_pct(spent, payload.limit_minor),
        currency=payload.currency,
    )


@router.delete("/budgets/{budget_id}")
def delete_budget(
    budget_id: str,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    cur = db.execute("DELETE FROM budgets WHERE id = ? AND user_id = ?", (budget_id, current_user["id"]))
    db.commit()
    if cur.rowcount == 0:
        raise HTTPException(status_code=404, detail="Bütçe bulunamadı.")
    return {"message": "Bütçe silindi."}


def _to_goal_response(row) -> SavingsGoalResponse:
    remaining = max(0, int(row["target_minor"]) - int(row["current_minor"]))
    return SavingsGoalResponse(
        id=row["id"],
        title=row["title"],
        target_minor=row["target_minor"],
        current_minor=row["current_minor"],
        remaining_minor=remaining,
        progress_pct=min(100.0, _pct(row["current_minor"], row["target_minor"])),
        currency=row["currency"],
        target_date=row["target_date"],
    )


@router.get("/goals", response_model=list[SavingsGoalResponse])
def list_goals(current_user: dict = Depends(get_current_user), db=Depends(get_db)):
    rows = db.execute(
        "SELECT * FROM savings_goals WHERE user_id = ? ORDER BY created_at DESC",
        (current_user["id"],),
    ).fetchall()
    return [_to_goal_response(r) for r in rows]


@router.post("/goals", response_model=SavingsGoalResponse, status_code=status.HTTP_201_CREATED)
def create_goal(
    payload: SavingsGoalCreate,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    goal_id = str(uuid.uuid4())
    db.execute(
        "INSERT INTO savings_goals (id, user_id, title, target_minor, current_minor, currency, target_date) "
        "VALUES (?, ?, ?, ?, ?, ?, ?)",
        (
            goal_id,
            current_user["id"],
            payload.title.strip(),
            payload.target_minor,
            payload.current_minor,
            payload.currency,
            payload.target_date,
        ),
    )
    db.commit()
    row = db.execute("SELECT * FROM savings_goals WHERE id = ? AND user_id = ?", (goal_id, current_user["id"])).fetchone()
    return _to_goal_response(row)


@router.patch("/goals/{goal_id}", response_model=SavingsGoalResponse)
def update_goal(
    goal_id: str,
    payload: SavingsGoalUpdate,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    existing = db.execute("SELECT * FROM savings_goals WHERE id = ? AND user_id = ?", (goal_id, current_user["id"])).fetchone()
    if not existing:
        raise HTTPException(status_code=404, detail="Hedef bulunamadı.")

    title = payload.title.strip() if payload.title is not None else existing["title"]
    target_minor = payload.target_minor if payload.target_minor is not None else existing["target_minor"]
    current_minor = payload.current_minor if payload.current_minor is not None else existing["current_minor"]
    target_date = payload.target_date if payload.target_date is not None else existing["target_date"]

    db.execute(
        "UPDATE savings_goals SET title = ?, target_minor = ?, current_minor = ?, target_date = ? WHERE id = ? AND user_id = ?",
        (title, target_minor, current_minor, target_date, goal_id, current_user["id"]),
    )
    db.commit()
    row = db.execute("SELECT * FROM savings_goals WHERE id = ? AND user_id = ?", (goal_id, current_user["id"])).fetchone()
    return _to_goal_response(row)


@router.delete("/goals/{goal_id}")
def delete_goal(
    goal_id: str,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    cur = db.execute("DELETE FROM savings_goals WHERE id = ? AND user_id = ?", (goal_id, current_user["id"]))
    db.commit()
    if cur.rowcount == 0:
        raise HTTPException(status_code=404, detail="Hedef bulunamadı.")
    return {"message": "Hedef silindi."}


@router.get("/dashboard/summary")
def get_dashboard_summary(current_user: dict = Depends(get_current_user), db=Depends(get_db)):
    uid = current_user["id"]
    cur = current_user["preferred_currency"]
    month = datetime.now(timezone.utc).strftime("%Y-%m")

    tx_rows = db.execute(
        "SELECT t.*, COALESCE(c.name_tr, 'Diğer') AS category_name_tr "
        "FROM transactions t LEFT JOIN categories c ON t.category_slug = c.slug "
        "WHERE t.user_id = ? ORDER BY t.occurred_at DESC",
        (uid,),
    ).fetchall()

    budget_rows = db.execute(
        "SELECT category_slug, limit_minor FROM budgets WHERE user_id = ? AND period_month = ?",
        (uid, month),
    ).fetchall()
    budgets_map = {r["category_slug"]: int(r["limit_minor"]) for r in budget_rows}

    items = [
        ExtractedItem(
            id=r["id"],
            type=r["type"],
            description=r["description"],
            amount_minor=r["amount_minor"],
            currency=r["currency"],
            occurred_at=r["occurred_at"],
            category_slug=r["category_slug"],
            category_name_tr=r["category_name_tr"],
        )
        for r in tx_rows
    ]
    metrics = compute_finance_metrics(items=items, currency=cur, budgets_by_category=budgets_map)

    total_budget_minor = sum(budgets_map.values())
    total_budget_used_minor = sum(
        c.total_minor for c in metrics.categories if c.category_slug in budgets_map
    )
    budget_utilization_pct = _pct(total_budget_used_minor, total_budget_minor) if total_budget_minor > 0 else 0.0

    goal_rows = db.execute("SELECT * FROM savings_goals WHERE user_id = ?", (uid,)).fetchall()
    total_goal_target = sum(int(g["target_minor"]) for g in goal_rows)
    total_goal_current = sum(int(g["current_minor"]) for g in goal_rows)
    goal_progress_pct = min(100.0, _pct(total_goal_current, total_goal_target)) if total_goal_target > 0 else 0.0

    # Monthly time-series aggregation (deterministic)
    monthly: dict[str, dict[str, int]] = {}
    for r in tx_rows:
        m_key = str(r["occurred_at"])[:7]
        if m_key not in monthly:
            monthly[m_key] = {"income_minor": 0, "expense_minor": 0}
        if r["type"] == "income":
            monthly[m_key]["income_minor"] += int(r["amount_minor"])
        elif r["type"] in ("expense", "debt_payment"):
            monthly[m_key]["expense_minor"] += int(r["amount_minor"])

    monthly_series = [
        {"month": k, "income_minor": v["income_minor"], "expense_minor": v["expense_minor"]}
        for k, v in sorted(monthly.items())[-6:]
    ]

    recent_transactions = [
        {
            "id": r["id"],
            "description": r["description"],
            "type": r["type"],
            "category_slug": r["category_slug"],
            "category_name_tr": r["category_name_tr"],
            "amount_minor": r["amount_minor"],
            "currency": r["currency"],
            "occurred_at": r["occurred_at"],
        }
        for r in tx_rows[:8]
    ]

    latest_job = db.execute(
        "SELECT id, status, result_json, created_at FROM analysis_jobs WHERE user_id = ? AND status = 'completed' ORDER BY created_at DESC LIMIT 1",
        (uid,),
    ).fetchone()

    return {
        "currency": cur,
        "metrics": metrics.model_dump(),
        "budget_total_minor": total_budget_minor,
        "budget_used_minor": total_budget_used_minor,
        "budget_utilization_pct": budget_utilization_pct,
        "goal_target_minor": total_goal_target,
        "goal_current_minor": total_goal_current,
        "goal_progress_pct": goal_progress_pct,
        "monthly_series": monthly_series,
        "recent_transactions": recent_transactions,
        "latest_analysis_id": latest_job["id"] if latest_job else None,
    }
