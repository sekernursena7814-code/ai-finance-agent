from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.finance import CurrencyCode, TransactionType

AnalysisStatus = Literal["queued", "running", "needs_input", "completed", "failed", "cancelled"]
RiskSeverity = Literal["info", "low", "medium", "high"]
CriticDecision = Literal["approved", "needs_revision", "needs_user_clarification"]


class PeriodRange(BaseModel):
    start: str | None = None
    end: str | None = None


class AnalysisCreateRequest(BaseModel):
    text: str = Field(..., min_length=3, max_length=10_000)
    period: PeriodRange | None = None
    currency: CurrencyCode = "TRY"
    save_extracted_transactions: bool = False
    provider: str | None = None


class ClarificationRequest(BaseModel):
    answers: dict[str, str] = Field(default_factory=dict)
    additional_text: str = Field(default="", max_length=4_000)


class ExtractedItem(BaseModel):
    id: str
    type: TransactionType
    description: str
    amount_minor: int = Field(..., gt=0)
    currency: str = "TRY"
    occurred_at: str | None = None
    category_slug: str = "other"
    category_name_tr: str = "Diğer"
    category_rationale: str = ""
    confidence: float = Field(default=0.85, ge=0.0, le=1.0)
    is_approximate: bool = False
    is_recurring: bool = False
    duplicate_candidate: bool = False
    needs_review: bool = False


class GoalIntent(BaseModel):
    title: str
    target_minor: int = Field(..., gt=0)
    months: int | None = None
    currency: str = "TRY"


class CategoryBreakdown(BaseModel):
    category_slug: str
    category_name_tr: str
    total_minor: int
    share_of_expense_pct: float
    share_of_income_pct: float
    is_essential: bool
    budget_limit_minor: int | None = None
    budget_variance_minor: int | None = None


class FinanceMetrics(BaseModel):
    currency: str
    total_income_minor: int
    total_expense_minor: int
    total_debt_payment_minor: int
    total_saving_minor: int
    total_outflow_minor: int
    net_cashflow_minor: int
    savings_rate_pct: float
    debt_to_income_pct: float
    essential_expense_pct: float
    discretionary_expense_pct: float
    goal_required_monthly_minor: int | None = None
    goal_gap_monthly_minor: int | None = None
    categories: list[CategoryBreakdown] = Field(default_factory=list)


class InsightItem(BaseModel):
    id: str
    title: str
    observation: str
    interpretation: str
    metric_ref: str


class RiskFlag(BaseModel):
    id: str
    severity: RiskSeverity
    title: str
    evidence: str
    explanation: str


class RecommendationItem(BaseModel):
    id: str
    title: str
    rationale: str
    action_text: str
    estimated_impact_minor: int | None = None
    priority: Literal["low", "medium", "high"]
    difficulty: Literal["easy", "medium", "hard"]
    user_decision: Literal["pending", "accepted", "rejected", "deferred"] = "pending"


class CriticResult(BaseModel):
    decision: CriticDecision
    needs_user_review: bool = False
    issues: list[str] = Field(default_factory=list)
    checked_rules: list[str] = Field(default_factory=list)


class AgentStepTrace(BaseModel):
    agent_name: str
    model_provider: str
    model_id: str
    status: str
    latency_ms: int
    summary: str


class AnalysisResultPayload(BaseModel):
    job_id: str
    status: AnalysisStatus
    currency: str
    extracted_items: list[ExtractedItem] = Field(default_factory=list)
    goals_detected: list[GoalIntent] = Field(default_factory=list)
    metrics: FinanceMetrics | None = None
    insights: list[InsightItem] = Field(default_factory=list)
    risks: list[RiskFlag] = Field(default_factory=list)
    recommendations: list[RecommendationItem] = Field(default_factory=list)
    clarification_questions: list[str] = Field(default_factory=list)
    quality: CriticResult | None = None
    executive_summary: str = ""
    agent_traces: list[AgentStepTrace] = Field(default_factory=list)
    prompt_injection_blocked: bool = False
    disclaimer: str = (
        "Bu çıktı yapay zekâ destekli finansal farkındalık ve eğitim amaçlıdır; "
        "lisanslı yatırım, kredi, vergi veya hukuki danışmanlık değildir."
    )
