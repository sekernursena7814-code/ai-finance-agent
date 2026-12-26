from __future__ import annotations

import json
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status

from app.config import settings
from app.db.database import get_db
from app.schemas.auth import AuthResponse, LoginRequest, ProfileUpdateRequest, RegisterRequest, UserResponse
from app.security.auth import (
    COOKIE_NAME,
    create_access_token,
    get_current_user,
    hash_password,
    verify_password,
)
from app.security.rate_limit import get_client_ip, rate_limiter

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


def _set_auth_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        key=COOKIE_NAME,
        value=token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        max_age=settings.jwt_expire_minutes * 60,
        path="/",
    )


def _to_user_response(row: dict) -> UserResponse:
    return UserResponse(
        id=row["id"],
        email=row["email"],
        full_name=row["full_name"],
        preferred_currency=row["preferred_currency"],
        timezone=row["timezone"],
        ai_processing_consent=bool(row["ai_processing_consent"]),
        created_at=row["created_at"],
    )


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, request: Request, response: Response, db=Depends(get_db)):
    rate_limiter.check(f"auth:reg:{get_client_ip(request)}", settings.rate_limit_auth_per_min, 60)

    existing = db.execute("SELECT id FROM users WHERE email = ?", (payload.email,)).fetchone()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Bu e-posta adresi ile kayıtlı bir hesap zaten mevcut.",
        )

    user_id = str(uuid.uuid4())
    pw_hash = hash_password(payload.password)
    db.execute(
        "INSERT INTO users (id, email, password_hash, full_name, preferred_currency, ai_processing_consent) "
        "VALUES (?, ?, ?, ?, ?, ?)",
        (
            user_id,
            payload.email,
            pw_hash,
            payload.full_name.strip(),
            payload.preferred_currency,
            int(payload.ai_processing_consent),
        ),
    )
    db.execute(
        "INSERT INTO audit_events (id, user_id, event_type, metadata_json) VALUES (?, ?, ?, ?)",
        (str(uuid.uuid4()), user_id, "user_registered", json.dumps({"consent": payload.ai_processing_consent})),
    )
    db.commit()

    row = dict(
        db.execute(
            "SELECT id, email, full_name, preferred_currency, timezone, ai_processing_consent, created_at "
            "FROM users WHERE id = ?",
            (user_id,),
        ).fetchone()
    )
    token = create_access_token(user_id, payload.email)
    _set_auth_cookie(response, token)
    return AuthResponse(user=_to_user_response(row), access_token=token)


@router.post("/login", response_model=AuthResponse)
def login(payload: LoginRequest, request: Request, response: Response, db=Depends(get_db)):
    rate_limiter.check(f"auth:login:{get_client_ip(request)}", settings.rate_limit_auth_per_min, 60)

    row = db.execute(
        "SELECT id, email, password_hash, full_name, preferred_currency, timezone, ai_processing_consent, created_at "
        "FROM users WHERE email = ?",
        (payload.email,),
    ).fetchone()
    if not row or not verify_password(payload.password, row["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="E-posta veya şifre hatalı.",
        )

    token = create_access_token(row["id"], row["email"])
    _set_auth_cookie(response, token)
    return AuthResponse(user=_to_user_response(dict(row)), access_token=token)


@router.post("/logout")
def logout(response: Response):
    response.delete_cookie(key=COOKIE_NAME, path="/")
    return {"message": "Oturum güvenli şekilde kapatıldı."}


@router.get("/me", response_model=UserResponse)
def get_me(current_user: dict = Depends(get_current_user)):
    return _to_user_response(current_user)


@router.patch("/me", response_model=UserResponse)
def update_me(
    payload: ProfileUpdateRequest,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    updates: list[str] = []
    values: list = []
    if payload.full_name is not None:
        updates.append("full_name = ?")
        values.append(payload.full_name.strip())
    if payload.preferred_currency is not None:
        updates.append("preferred_currency = ?")
        values.append(payload.preferred_currency)
    if payload.timezone is not None:
        updates.append("timezone = ?")
        values.append(payload.timezone.strip())
    if payload.ai_processing_consent is not None:
        updates.append("ai_processing_consent = ?")
        values.append(int(payload.ai_processing_consent))

    if updates:
        updates.append("updated_at = datetime('now')")
        values.append(current_user["id"])
        db.execute(f"UPDATE users SET {', '.join(updates)} WHERE id = ?", tuple(values))
        db.commit()

    row = dict(
        db.execute(
            "SELECT id, email, full_name, preferred_currency, timezone, ai_processing_consent, created_at "
            "FROM users WHERE id = ?",
            (current_user["id"],),
        ).fetchone()
    )
    return _to_user_response(row)


@router.get("/me/export")
def export_my_data(current_user: dict = Depends(get_current_user), db=Depends(get_db)):
    """KVKK Data Portability: Exports only the authenticated user's own data."""
    uid = current_user["id"]
    txs = [dict(r) for r in db.execute("SELECT * FROM transactions WHERE user_id = ?", (uid,)).fetchall()]
    budgets = [dict(r) for r in db.execute("SELECT * FROM budgets WHERE user_id = ?", (uid,)).fetchall()]
    goals = [dict(r) for r in db.execute("SELECT * FROM savings_goals WHERE user_id = ?", (uid,)).fetchall()]
    jobs = [
        dict(r)
        for r in db.execute(
            "SELECT id, status, currency, period_start, period_end, created_at, completed_at FROM analysis_jobs WHERE user_id = ?",
            (uid,),
        ).fetchall()
    ]
    return {
        "profile": _to_user_response(current_user).model_dump(),
        "transactions": txs,
        "budgets": budgets,
        "savings_goals": goals,
        "analysis_jobs": jobs,
    }


@router.delete("/me")
def delete_my_account(
    response: Response,
    current_user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    """KVKK Right to Erasure: Permanently deletes user, cascading records, and PDF report files."""
    uid = current_user["id"]
    report_rows = db.execute("SELECT file_path FROM reports WHERE user_id = ?", (uid,)).fetchall()
    for row in report_rows:
        try:
            Path(row["file_path"]).unlink(missing_ok=True)
        except Exception:
            pass

    db.execute("DELETE FROM users WHERE id = ?", (uid,))
    db.commit()
    response.delete_cookie(key=COOKIE_NAME, path="/")
    return {"message": "Hesabınız ve tüm finansal verileriniz kalıcı olarak silindi."}
