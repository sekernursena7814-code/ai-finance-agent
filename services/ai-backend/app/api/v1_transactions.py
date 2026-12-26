from __future__ import annotations

import csv
import io
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from pydantic import BaseModel, Field

from app.config import settings
from app.db.database import get_db
from app.finance.engine import parse_turkish_amount_to_minor
from app.schemas.finance import TransactionCreate, TransactionResponse, TransactionUpdate
from app.security.auth import get_current_user
from app.security.sanitizer import is_csv_formula_attempt, sanitize_csv_cell

router = APIRouter(prefix="/api/v1", tags=["transactions"])


def _row_to_tx(row) -> TransactionResponse:
    return TransactionResponse(
        id=row["id"],
        category_slug=row["category_slug"],
        category_name_tr=row["category_name_tr"],
        type=row["type"],
        description=row["description"],
        amount_minor=row["amount_minor"],
        currency=row["currency"],
        occurred_at=row["occurred_at"],
        is_approximate=bool(row["is_approximate"]),
        source=row["source"],
        created_at=row["created_at"],
    )


@router.get("/categories")
def list_categories(db=Depends(get_db)):
    rows = db.execute("SELECT slug, name_tr, kind, color, is_essential FROM categories ORDER BY name_tr").fetchall()
    return [dict(r) for r in rows]


@router.get("/transactions", response_model=list[TransactionResponse])
def list_transactions(
    tx_type: str | None = Query(default=None, alias="type"),
    category_slug: str | None = Query(default=None),
    search: str | None = Query(default=None, max_length=100),
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    sql = (
        "SELECT t.*, COALESCE(c.name_tr, 'Diğer') AS category_name_tr "
        "FROM transactions t LEFT JOIN categories c ON t.category_slug = c.slug "
        "WHERE t.user_id = ?"
    )
    params: list = [current_user["id"]]
    if tx_type:
        sql += " AND t.type = ?"
        params.append(tx_type)
    if category_slug:
        sql += " AND t.category_slug = ?"
        params.append(category_slug)
    if search:
        sql += " AND lower(t.description) LIKE ?"
        params.append(f"%{search.strip().lower()}%")
    sql += " ORDER BY t.occurred_at DESC, t.created_at DESC LIMIT 500"
    rows = db.execute(sql, tuple(params)).fetchall()
    return [_row_to_tx(r) for r in rows]


@router.post("/transactions", response_model=TransactionResponse, status_code=status.HTTP_201_CREATED)
def create_transaction(
    payload: TransactionCreate,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    cat = db.execute("SELECT slug FROM categories WHERE slug = ?", (payload.category_slug,)).fetchone()
    cat_slug = payload.category_slug if cat else "other"
    tx_id = str(uuid.uuid4())
    db.execute(
        "INSERT INTO transactions (id, user_id, category_slug, type, description, amount_minor, currency, occurred_at, is_approximate, source) "
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (
            tx_id,
            current_user["id"],
            cat_slug,
            payload.type,
            sanitize_csv_cell(payload.description),
            payload.amount_minor,
            payload.currency,
            payload.occurred_at,
            int(payload.is_approximate),
            payload.source,
        ),
    )
    db.commit()
    row = db.execute(
        "SELECT t.*, COALESCE(c.name_tr, 'Diğer') AS category_name_tr "
        "FROM transactions t LEFT JOIN categories c ON t.category_slug = c.slug "
        "WHERE t.id = ? AND t.user_id = ?",
        (tx_id, current_user["id"]),
    ).fetchone()
    return _row_to_tx(row)


@router.patch("/transactions/{tx_id}", response_model=TransactionResponse)
def update_transaction(
    tx_id: str,
    payload: TransactionUpdate,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    existing = db.execute(
        "SELECT id FROM transactions WHERE id = ? AND user_id = ?",
        (tx_id, current_user["id"]),
    ).fetchone()
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="İşlem bulunamadı.")

    updates: list[str] = []
    values: list = []
    if payload.type is not None:
        updates.append("type = ?")
        values.append(payload.type)
    if payload.category_slug is not None:
        cat = db.execute("SELECT slug FROM categories WHERE slug = ?", (payload.category_slug,)).fetchone()
        updates.append("category_slug = ?")
        values.append(payload.category_slug if cat else "other")
    if payload.description is not None:
        updates.append("description = ?")
        values.append(sanitize_csv_cell(payload.description))
    if payload.amount_minor is not None:
        updates.append("amount_minor = ?")
        values.append(payload.amount_minor)
    if payload.currency is not None:
        updates.append("currency = ?")
        values.append(payload.currency)
    if payload.occurred_at is not None:
        updates.append("occurred_at = ?")
        values.append(payload.occurred_at)
    if payload.is_approximate is not None:
        updates.append("is_approximate = ?")
        values.append(int(payload.is_approximate))

    if updates:
        updates.append("updated_at = datetime('now')")
        values.extend([tx_id, current_user["id"]])
        db.execute(f"UPDATE transactions SET {', '.join(updates)} WHERE id = ? AND user_id = ?", tuple(values))
        db.commit()

    row = db.execute(
        "SELECT t.*, COALESCE(c.name_tr, 'Diğer') AS category_name_tr "
        "FROM transactions t LEFT JOIN categories c ON t.category_slug = c.slug "
        "WHERE t.id = ? AND t.user_id = ?",
        (tx_id, current_user["id"]),
    ).fetchone()
    return _row_to_tx(row)


@router.delete("/transactions/{tx_id}")
def delete_transaction(
    tx_id: str,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    cur = db.execute(
        "DELETE FROM transactions WHERE id = ? AND user_id = ?",
        (tx_id, current_user["id"]),
    )
    db.commit()
    if cur.rowcount == 0:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="İşlem bulunamadı.")
    return {"message": "İşlem silindi."}


class CsvConfirmItem(BaseModel):
    description: str = Field(..., min_length=1, max_length=240)
    amount_minor: int = Field(..., gt=0)
    type: str = "expense"
    category_slug: str = "other"
    currency: str = "TRY"
    occurred_at: str


class CsvConfirmRequest(BaseModel):
    filename: str = "import.csv"
    items: list[CsvConfirmItem] = Field(..., max_length=2_000)


@router.post("/transactions/csv/preview")
async def preview_csv_import(
    file: UploadFile = File(...),
    current_user: dict = Depends(get_current_user),
):
    """Parses CSV safely without writing to DB; flags formula injection & invalid rows."""
    content = await file.read()
    if len(content) > settings.max_csv_size_bytes:
        raise HTTPException(status_code=413, detail="CSV dosyası 2 MB sınırını aşıyor.")

    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = content.decode("latin-1", errors="replace")

    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames:
        raise HTTPException(status_code=400, detail="CSV başlık satırı okunamadı.")

    valid_rows: list[dict] = []
    invalid_rows: list[dict] = []
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    for idx, row in enumerate(reader, start=2):
        if idx > settings.max_csv_rows + 1:
            break
        norm = {str(k).strip().lower(): str(v or "").strip() for k, v in row.items() if k is not None}
        desc_raw = norm.get("description") or norm.get("aciklama") or norm.get("açıklama") or ""
        amt_raw = norm.get("amount") or norm.get("tutar") or ""
        date_raw = norm.get("date") or norm.get("tarih") or today
        type_raw = (norm.get("type") or norm.get("tur") or norm.get("tür") or "expense").lower()
        cat_raw = norm.get("category") or norm.get("kategori") or "other"
        cur_raw = (norm.get("currency") or norm.get("para_birimi") or "TRY").upper()

        if is_csv_formula_attempt(desc_raw):
            invalid_rows.append({"row": idx, "reason": "Güvenlik: Formül enjeksiyonu şüphesi tespit edildi.", "raw": desc_raw})
            continue

        minor = parse_turkish_amount_to_minor(amt_raw)
        if not desc_raw or not minor:
            invalid_rows.append({"row": idx, "reason": "Açıklama veya tutar geçersiz.", "raw": f"{desc_raw} | {amt_raw}"})
            continue

        tx_type = "income" if type_raw in ("income", "gelir") else ("debt_payment" if type_raw in ("debt_payment", "borc", "borç") else "expense")
        valid_rows.append(
            {
                "description": sanitize_csv_cell(desc_raw),
                "amount_minor": minor,
                "type": tx_type,
                "category_slug": cat_raw if cat_raw else "other",
                "currency": cur_raw if cur_raw in ("TRY", "USD", "EUR") else "TRY",
                "occurred_at": date_raw[:10],
            }
        )

    return {
        "filename": file.filename or "import.csv",
        "total_rows": len(valid_rows) + len(invalid_rows),
        "valid_rows": valid_rows,
        "invalid_rows": invalid_rows,
    }


@router.post("/transactions/csv/confirm")
def confirm_csv_import(
    payload: CsvConfirmRequest,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    """Saves user-confirmed CSV rows with duplicate detection."""
    uid = current_user["id"]
    imported = 0
    skipped = 0

    for item in payload.items:
        safe_desc = sanitize_csv_cell(item.description)
        dup = db.execute(
            "SELECT id FROM transactions WHERE user_id = ? AND description = ? AND amount_minor = ? AND occurred_at = ?",
            (uid, safe_desc, item.amount_minor, item.occurred_at),
        ).fetchone()
        if dup:
            skipped += 1
            continue

        cat = db.execute("SELECT slug FROM categories WHERE slug = ?", (item.category_slug,)).fetchone()
        cat_slug = item.category_slug if cat else "other"
        tx_type = item.type if item.type in ("income", "expense", "debt_payment", "saving") else "expense"
        db.execute(
            "INSERT INTO transactions (id, user_id, category_slug, type, description, amount_minor, currency, occurred_at, is_approximate, source) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 'csv_import')",
            (
                str(uuid.uuid4()),
                uid,
                cat_slug,
                tx_type,
                safe_desc,
                item.amount_minor,
                item.currency if item.currency in ("TRY", "USD", "EUR") else "TRY",
                item.occurred_at,
            ),
        )
        imported += 1

    db.execute(
        "INSERT INTO imports (id, user_id, filename, row_count, imported_count, skipped_duplicates) VALUES (?, ?, ?, ?, ?, ?)",
        (str(uuid.uuid4()), uid, payload.filename[:120], len(payload.items), imported, skipped),
    )
    db.commit()
    return {"imported_count": imported, "skipped_duplicates": skipped}
