from __future__ import annotations

import re
from typing import Literal

from pydantic import BaseModel, Field, field_validator

EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$")


class RegisterRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=120)
    password: str = Field(..., min_length=8, max_length=128)
    full_name: str = Field(default="", max_length=100)
    preferred_currency: Literal["TRY", "USD", "EUR"] = "TRY"
    ai_processing_consent: bool = True

    @field_validator("email")
    @classmethod
    def validate_email(cls, v: str) -> str:
        val = v.strip().lower()
        if not EMAIL_RE.match(val):
            raise ValueError("Geçerli bir e-posta adresi giriniz.")
        return val


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=120)
    password: str = Field(..., min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, v: str) -> str:
        return v.strip().lower()


class ProfileUpdateRequest(BaseModel):
    full_name: str | None = Field(default=None, max_length=100)
    preferred_currency: Literal["TRY", "USD", "EUR"] | None = None
    timezone: str | None = Field(default=None, max_length=64)
    ai_processing_consent: bool | None = None


class UserResponse(BaseModel):
    id: str
    email: str
    full_name: str
    preferred_currency: str
    timezone: str
    ai_processing_consent: bool
    created_at: str


class AuthResponse(BaseModel):
    user: UserResponse
    access_token: str
    token_type: str = "bearer"
