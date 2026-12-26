from __future__ import annotations

from abc import ABC, abstractmethod

from app.schemas.analysis import (
    CriticResult,
    ExtractedItem,
    FinanceMetrics,
    GoalIntent,
    InsightItem,
    RecommendationItem,
    RiskFlag,
)


class LLMProvider(ABC):
    provider_name: str = "base"
    model_id: str = "base"

    @abstractmethod
    def extract_items(
        self, text: str, currency: str
    ) -> tuple[list[ExtractedItem], list[GoalIntent], list[str]]:
        """Extracts financial transactions, savings goals, and clarification questions."""

    @abstractmethod
    def categorize_items(self, items: list[ExtractedItem]) -> list[ExtractedItem]:
        """Assigns standardized category slugs, Turkish labels, rationales, and confidence."""

    @abstractmethod
    def generate_insights(
        self, metrics: FinanceMetrics, items: list[ExtractedItem], goals: list[GoalIntent]
    ) -> list[InsightItem]:
        """Generates evidence-backed insights strictly from Finance Engine metrics."""

    @abstractmethod
    def detect_risks(
        self, metrics: FinanceMetrics, items: list[ExtractedItem]
    ) -> list[RiskFlag]:
        """Detects explainable, evidence-backed financial risks."""

    @abstractmethod
    def generate_recommendations(
        self,
        metrics: FinanceMetrics,
        risks: list[RiskFlag],
        goals: list[GoalIntent],
    ) -> list[RecommendationItem]:
        """Generates realistic, non-judgmental savings recommendations."""

    @abstractmethod
    def run_critic(
        self,
        metrics: FinanceMetrics,
        items: list[ExtractedItem],
        insights: list[InsightItem],
        risks: list[RiskFlag],
        recommendations: list[RecommendationItem],
    ) -> CriticResult:
        """Validates consistency with Finance Engine and financial advice boundaries."""

    @abstractmethod
    def build_executive_summary(
        self,
        metrics: FinanceMetrics,
        risks: list[RiskFlag],
        recommendations: list[RecommendationItem],
        goals: list[GoalIntent],
    ) -> str:
        """Builds a concise Turkish executive summary."""
