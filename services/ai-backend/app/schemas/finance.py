from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

TransactionType = Literal["income", "expense", "debt_payment", "saving"]
TransactionSource = Literal["manual", "ai_extraction", "csv_import"]
CurrencyCode = Literal["TRY", "USD", "EUR"]


class TransactionCreate(BaseModel):
    type: TransactionType
    category_slug: str = Field(default="other", max_length=40)
    description: str = Field(..., min_length=1, max_length=240)
    amount_minor: int = Field(..., gt=0, le=100_000_000_000)
    currency: CurrencyCode = "TRY"
    occurred_at: str = Field(..., min_length=10, max_length=32)
    is_approximate: bool = False
    source: TransactionSource = "manual"


class TransactionUpdate(BaseModel):
    type: TransactionType | None = None
    category_slug: str | None = Field(default=None, max_length=40)
    description: str | None = Field(default=None, min_length=1, max_length=240)
    amount_minor: int | None = Field(default=None, gt=0, le=100_000_000_000)
    currency: CurrencyCode | None = None
    occurred_at: str | None = Field(default=None, min_length=10, max_length=32)
    is_approximate: bool | None = None


class TransactionResponse(BaseModel):
    id: str
    category_slug: str
    category_name_tr: str = "Diğer"
    type: TransactionType
    description: str
    amount_minor: int
    currency: str
    occurred_at: str
    is_approximate: bool
    source: str
    created_at: str


class BudgetCreate(BaseModel):
    category_slug: str = Field(..., min_length=1, max_length=40)
    period_month: str = Field(..., pattern=r"^\d{4}-\d{2}$")
    limit_minor: int = Field(..., gt=0, le=100_000_000_000)
    currency: CurrencyCode = "TRY"


class BudgetResponse(BaseModel):
    id: str
    category_slug: str
    category_name_tr: str
    period_month: str
    limit_minor: int
    spent_minor: int = 0
    utilization_pct: float = 0.0
    currency: str


class SavingsGoalCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=120)
    target_minor: int = Field(..., gt=0, le=100_000_000_000)
    current_minor: int = Field(default=0, ge=0, le=100_000_000_000)
    currency: CurrencyCode = "TRY"
    target_date: str | None = None


class SavingsGoalUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=120)
    target_minor: int | None = Field(default=None, gt=0, le=100_000_000_000)
    current_minor: int | None = Field(default=None, ge=0, le=100_000_000_000)
    target_date: str | None = None


class SavingsGoalResponse(BaseModel):
    id: str
    title: str
    target_minor: int
    current_minor: int
    remaining_minor: int
    progress_pct: float
    currency: str
    target_date: str | None = None
