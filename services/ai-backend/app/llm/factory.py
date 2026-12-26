from __future__ import annotations

import json
import logging

import httpx

from app.config import settings
from app.llm.local_free import LocalFreeFinanceProvider
from app.prompts.catalog import REPORT_PROMPT, SYSTEM_BASE_PROMPT
from app.schemas.analysis import FinanceMetrics, GoalIntent, RecommendationItem, RiskFlag

logger = logging.getLogger(__name__)


class OllamaFreeProvider(LocalFreeFinanceProvider):
    """
    100% Free Local LLM adapter using Ollama (http://127.0.0.1:11434).
    Safely falls back to LocalFreeFinanceProvider if Ollama is offline.
    """

    provider_name = "ollama"

    def __init__(self) -> None:
        self.model_id = settings.ollama_model
        self.base_url = settings.ollama_base_url.rstrip("/")

    def build_executive_summary(
        self,
        metrics: FinanceMetrics,
        risks: list[RiskFlag],
        recommendations: list[RecommendationItem],
        goals: list[GoalIntent],
    ) -> str:
        fallback = super().build_executive_summary(metrics, risks, recommendations, goals)
        try:
            payload = {
                "model": self.model_id,
                "stream": False,
                "messages": [
                    {"role": "system", "content": SYSTEM_BASE_PROMPT + "\n" + REPORT_PROMPT},
                    {
                        "role": "user",
                        "content": json.dumps(
                            {
                                "metrics": metrics.model_dump(),
                                "risk_count": len(risks),
                                "recommendations": [r.title for r in recommendations],
                            },
                            ensure_ascii=False,
                        ),
                    },
                ],
            }
            with httpx.Client(timeout=8.0) as client:
                resp = client.post(f"{self.base_url}/api/chat", json=payload)
                resp.raise_for_status()
                content = resp.json().get("message", {}).get("content", "").strip()
                return content or fallback
        except Exception:
            logger.info("Ollama unreachable; safely falling back to local_free summary.")
            return fallback


class GeminiProvider(LocalFreeFinanceProvider):
    """
    Google Gemini adapter (supports Google AI Studio Free Tier for synthetic educational data
    and Paid Tier for production). Safely falls back if key is missing or network fails.
    """

    provider_name = "gemini"

    def __init__(self) -> None:
        self.model_id = settings.gemini_model_analysis
        self.api_key = settings.google_api_key

    def build_executive_summary(
        self,
        metrics: FinanceMetrics,
        risks: list[RiskFlag],
        recommendations: list[RecommendationItem],
        goals: list[GoalIntent],
    ) -> str:
        fallback = super().build_executive_summary(metrics, risks, recommendations, goals)
        if not self.api_key:
            return fallback
        try:
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{self.model_id}:generateContent?key={self.api_key}"
            body = {
                "systemInstruction": {"parts": [{"text": SYSTEM_BASE_PROMPT + "\n" + REPORT_PROMPT}]},
                "contents": [
                    {
                        "parts": [
                            {
                                "text": "Aşağıdaki doğrulanmış Finance Engine verilerini 3-4 cümleyle Türkçe özetle:\n"
                                + json.dumps(metrics.model_dump(), ensure_ascii=False)
                            }
                        ]
                    }
                ],
            }
            with httpx.Client(timeout=12.0) as client:
                resp = client.post(url, json=body)
                resp.raise_for_status()
                candidates = resp.json().get("candidates", [])
                if candidates:
                    text = candidates[0].get("content", {}).get("parts", [{}])[0].get("text", "").strip()
                    if text:
                        return text
        except Exception:
            logger.info("Gemini call failed; using safe local_free fallback.")
        return fallback


class OpenAIProvider(LocalFreeFinanceProvider):
    """
    OpenAI Responses API adapter (/v1/responses).
    Respects reasoning model parameter rules (no temperature/top_p override on reasoning models).
    """

    provider_name = "openai"

    def __init__(self) -> None:
        self.model_id = settings.openai_model_analysis
        self.api_key = settings.openai_api_key

    def build_executive_summary(
        self,
        metrics: FinanceMetrics,
        risks: list[RiskFlag],
        recommendations: list[RecommendationItem],
        goals: list[GoalIntent],
    ) -> str:
        fallback = super().build_executive_summary(metrics, risks, recommendations, goals)
        if not self.api_key:
            return fallback
        try:
            headers = {"Authorization": f"Bearer {self.api_key}", "Content-Type": "application/json"}
            body = {
                "model": self.model_id,
                "instructions": SYSTEM_BASE_PROMPT + "\n" + REPORT_PROMPT,
                "input": "Aşağıdaki doğrulanmış Finance Engine verilerini 3-4 cümleyle Türkçe özetle:\n"
                + json.dumps(metrics.model_dump(), ensure_ascii=False),
            }
            with httpx.Client(timeout=15.0) as client:
                resp = client.post("https://api.openai.com/v1/responses", headers=headers, json=body)
                resp.raise_for_status()
                data = resp.json()
                text = (data.get("output_text") or "").strip()
                if text:
                    return text
        except Exception:
            logger.info("OpenAI Responses API call failed; using safe local_free fallback.")
        return fallback


class AnthropicProvider(LocalFreeFinanceProvider):
    """
    Anthropic Messages API adapter with Claude 5.6 Structured Outputs v2 safety
    (explicitly guards against stop_reason == 'schema_enforcement_failed').
    """

    provider_name = "anthropic"

    def __init__(self) -> None:
        self.model_id = settings.claude_model_analysis
        self.api_key = settings.anthropic_api_key

    def build_executive_summary(
        self,
        metrics: FinanceMetrics,
        risks: list[RiskFlag],
        recommendations: list[RecommendationItem],
        goals: list[GoalIntent],
    ) -> str:
        fallback = super().build_executive_summary(metrics, risks, recommendations, goals)
        if not self.api_key:
            return fallback
        try:
            headers = {
                "x-api-key": self.api_key,
                "anthropic-version": "2023-06-01",
                "Content-Type": "application/json",
            }
            body = {
                "model": self.model_id,
                "max_tokens": 512,
                "system": SYSTEM_BASE_PROMPT + "\n" + REPORT_PROMPT,
                "messages": [
                    {
                        "role": "user",
                        "content": "Aşağıdaki doğrulanmış Finance Engine verilerini 3-4 cümleyle Türkçe özetle:\n"
                        + json.dumps(metrics.model_dump(), ensure_ascii=False),
                    }
                ],
            }
            with httpx.Client(timeout=15.0) as client:
                resp = client.post("https://api.anthropic.com/v1/messages", headers=headers, json=body)
                resp.raise_for_status()
                data = resp.json()
                if data.get("stop_reason") == "schema_enforcement_failed":
                    logger.warning("Anthropic schema_enforcement_failed; falling back safely.")
                    return fallback
                blocks = data.get("content", [])
                if blocks and isinstance(blocks[0], dict):
                    text = str(blocks[0].get("text", "")).strip()
                    if text:
                        return text
        except Exception:
            logger.info("Anthropic call failed; using safe local_free fallback.")
        return fallback


def get_llm_provider(requested: str | None = None) -> LocalFreeFinanceProvider:
    name = (requested or settings.default_llm_provider or "local_free").strip().lower()
    if name == "ollama":
        return OllamaFreeProvider()
    if name == "gemini" and settings.google_api_key:
        return GeminiProvider()
    if name == "openai" and settings.openai_api_key:
        return OpenAIProvider()
    if name == "anthropic" and settings.anthropic_api_key:
        return AnthropicProvider()
    return LocalFreeFinanceProvider()
