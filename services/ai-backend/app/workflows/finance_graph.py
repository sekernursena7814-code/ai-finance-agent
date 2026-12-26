from __future__ import annotations

import time
from collections.abc import Callable
from typing import Any, TypedDict

try:
    from langgraph.graph import END, StateGraph  # type: ignore
except Exception:
    END = "__end__"

    class _CompiledStateGraph:
        def __init__(self, entry: str, nodes: dict[str, Callable], edges: dict[str, str], cond_edges: dict[str, tuple[Callable, dict[str, str]]]):
            self._entry = entry
            self._nodes = nodes
            self._edges = edges
            self._cond_edges = cond_edges

        def invoke(self, initial_state: dict[str, Any]) -> dict[str, Any]:
            state = dict(initial_state)
            current = self._entry
            for _ in range(32):  # hard cycle guard
                if current == END or current not in self._nodes:
                    break
                updates = self._nodes[current](state)
                if isinstance(updates, dict):
                    state.update(updates)
                if current in self._cond_edges:
                    router, mapping = self._cond_edges[current]
                    current = mapping.get(router(state), END)
                else:
                    current = self._edges.get(current, END)
            return state

    class StateGraph:  # type: ignore
        """Pure-Python LangGraph-compatible StateGraph fallback (safe under Windows Smart App Control)."""
        def __init__(self, _state_schema: Any):
            self._nodes: dict[str, Callable] = {}
            self._edges: dict[str, str] = {}
            self._cond_edges: dict[str, tuple[Callable, dict[str, str]]] = {}
            self._entry = ""

        def add_node(self, name: str, fn: Callable) -> None:
            self._nodes[name] = fn

        def set_entry_point(self, name: str) -> None:
            self._entry = name

        def add_edge(self, src: str, dst: str) -> None:
            self._edges[src] = dst

        def add_conditional_edges(self, src: str, router: Callable, mapping: dict[str, str]) -> None:
            self._cond_edges[src] = (router, mapping)

        def compile(self) -> _CompiledStateGraph:
            return _CompiledStateGraph(self._entry, self._nodes, self._edges, self._cond_edges)

from app.finance.engine import compute_finance_metrics, format_minor_tr
from app.llm.factory import get_llm_provider
from app.schemas.analysis import (
    AgentStepTrace,
    AnalysisResultPayload,
    CriticResult,
    ExtractedItem,
    FinanceMetrics,
    GoalIntent,
    InsightItem,
    RecommendationItem,
    RiskFlag,
)
from app.security.sanitizer import detect_prompt_injection, sanitize_untrusted_text


class GraphState(TypedDict, total=False):
    job_id: str
    raw_text: str
    currency: str
    provider_name: str | None
    budgets_by_category: dict[str, int]
    prompt_injection_blocked: bool
    extracted_items: list[ExtractedItem]
    goals_detected: list[GoalIntent]
    clarification_questions: list[str]
    metrics: FinanceMetrics | None
    insights: list[InsightItem]
    risks: list[RiskFlag]
    recommendations: list[RecommendationItem]
    quality: CriticResult | None
    executive_summary: str
    status: str
    traces: list[AgentStepTrace]


def _build_graph():
    def node_extraction(state: GraphState) -> GraphState:
        t0 = time.perf_counter()
        provider = get_llm_provider(state.get("provider_name"))
        text = sanitize_untrusted_text(state["raw_text"])
        injections = detect_prompt_injection(text)
        items, goals, questions = provider.extract_items(text, state["currency"])
        ms = int((time.perf_counter() - t0) * 1000)

        trace = AgentStepTrace(
            agent_name="Extraction Agent",
            model_provider=provider.provider_name,
            model_id=provider.model_id,
            status="completed" if items else "needs_input",
            latency_ms=ms,
            summary=f"{len(items)} işlem ve {len(goals)} hedef çıkarıldı."
            + (" (Prompt injection girişimi izole edildi.)" if injections else ""),
        )
        return {
            "prompt_injection_blocked": bool(injections),
            "extracted_items": items,
            "goals_detected": goals,
            "clarification_questions": questions,
            "status": "running" if items else "needs_input",
            "traces": [*state.get("traces", []), trace],
        }

    def route_after_extraction(state: GraphState) -> str:
        if not state.get("extracted_items"):
            return "needs_input_end"
        return "categorization"

    def node_categorization(state: GraphState) -> GraphState:
        t0 = time.perf_counter()
        provider = get_llm_provider(state.get("provider_name"))
        categorized = provider.categorize_items(state.get("extracted_items", []))
        ms = int((time.perf_counter() - t0) * 1000)
        trace = AgentStepTrace(
            agent_name="Categorization Agent",
            model_provider=provider.provider_name,
            model_id=provider.model_id,
            status="completed",
            latency_ms=ms,
            summary=f"{len(categorized)} işlem standart kategorilere ayrıldı.",
        )
        return {
            "extracted_items": categorized,
            "traces": [*state.get("traces", []), trace],
        }

    def node_finance_engine(state: GraphState) -> GraphState:
        t0 = time.perf_counter()
        metrics = compute_finance_metrics(
            items=state.get("extracted_items", []),
            currency=state["currency"],
            budgets_by_category=state.get("budgets_by_category", {}),
            goals=state.get("goals_detected", []),
        )
        ms = int((time.perf_counter() - t0) * 1000)
        trace = AgentStepTrace(
            agent_name="Deterministic Finance Engine",
            model_provider="deterministic_python",
            model_id="decimal-minor-unit-v1",
            status="completed",
            latency_ms=ms,
            summary=f"Net nakit akışı: {format_minor_tr(metrics.net_cashflow_minor, metrics.currency)}, Tasarruf oranı: %{metrics.savings_rate_pct:.1f}.",
        )
        return {
            "metrics": metrics,
            "traces": [*state.get("traces", []), trace],
        }

    def node_analysis(state: GraphState) -> GraphState:
        t0 = time.perf_counter()
        provider = get_llm_provider(state.get("provider_name"))
        insights = provider.generate_insights(
            state["metrics"], state.get("extracted_items", []), state.get("goals_detected", [])
        )
        ms = int((time.perf_counter() - t0) * 1000)
        trace = AgentStepTrace(
            agent_name="Financial Analysis Agent",
            model_provider=provider.provider_name,
            model_id=provider.model_id,
            status="completed",
            latency_ms=ms,
            summary=f"{len(insights)} kanıta dayalı finansal içgörü üretildi.",
        )
        return {
            "insights": insights,
            "traces": [*state.get("traces", []), trace],
        }

    def node_risk(state: GraphState) -> GraphState:
        t0 = time.perf_counter()
        provider = get_llm_provider(state.get("provider_name"))
        risks = provider.detect_risks(state["metrics"], state.get("extracted_items", []))
        ms = int((time.perf_counter() - t0) * 1000)
        trace = AgentStepTrace(
            agent_name="Risk & Anomaly Agent",
            model_provider=provider.provider_name,
            model_id=provider.model_id,
            status="completed",
            latency_ms=ms,
            summary=f"{len(risks)} risk/dikkat noktası tespit edildi.",
        )
        return {
            "risks": risks,
            "traces": [*state.get("traces", []), trace],
        }

    def node_savings(state: GraphState) -> GraphState:
        t0 = time.perf_counter()
        provider = get_llm_provider(state.get("provider_name"))
        recs = provider.generate_recommendations(
            state["metrics"], state.get("risks", []), state.get("goals_detected", [])
        )
        ms = int((time.perf_counter() - t0) * 1000)
        trace = AgentStepTrace(
            agent_name="Savings Coach Agent",
            model_provider=provider.provider_name,
            model_id=provider.model_id,
            status="completed",
            latency_ms=ms,
            summary=f"{len(recs)} uygulanabilir tasarruf önerisi oluşturuldu.",
        )
        return {
            "recommendations": recs,
            "traces": [*state.get("traces", []), trace],
        }

    def node_critic(state: GraphState) -> GraphState:
        t0 = time.perf_counter()
        provider = get_llm_provider(state.get("provider_name"))
        quality = provider.run_critic(
            state["metrics"],
            state.get("extracted_items", []),
            state.get("insights", []),
            state.get("risks", []),
            state.get("recommendations", []),
        )
        ms = int((time.perf_counter() - t0) * 1000)
        trace = AgentStepTrace(
            agent_name="Critic / QA Agent",
            model_provider=provider.provider_name,
            model_id=provider.model_id,
            status=quality.decision,
            latency_ms=ms,
            summary=f"Kalite kararı: {quality.decision} ({len(quality.checked_rules)} kural doğrulandı).",
        )
        return {
            "quality": quality,
            "traces": [*state.get("traces", []), trace],
        }

    def node_report(state: GraphState) -> GraphState:
        t0 = time.perf_counter()
        provider = get_llm_provider(state.get("provider_name"))
        summary = provider.build_executive_summary(
            state["metrics"],
            state.get("risks", []),
            state.get("recommendations", []),
            state.get("goals_detected", []),
        )
        ms = int((time.perf_counter() - t0) * 1000)
        trace = AgentStepTrace(
            agent_name="Report Agent",
            model_provider=provider.provider_name,
            model_id=provider.model_id,
            status="completed",
            latency_ms=ms,
            summary="Yönetici özeti ve rapor verisi hazırlandı.",
        )
        return {
            "executive_summary": summary,
            "status": "completed",
            "traces": [*state.get("traces", []), trace],
        }

    workflow = StateGraph(GraphState)
    workflow.add_node("extraction", node_extraction)
    workflow.add_node("categorization", node_categorization)
    workflow.add_node("finance_engine", node_finance_engine)
    workflow.add_node("analysis", node_analysis)
    workflow.add_node("risk", node_risk)
    workflow.add_node("savings", node_savings)
    workflow.add_node("critic", node_critic)
    workflow.add_node("report", node_report)

    workflow.set_entry_point("extraction")
    workflow.add_conditional_edges(
        "extraction",
        route_after_extraction,
        {
            "needs_input_end": END,
            "categorization": "categorization",
        },
    )
    workflow.add_edge("categorization", "finance_engine")
    workflow.add_edge("finance_engine", "analysis")
    workflow.add_edge("analysis", "risk")
    workflow.add_edge("risk", "savings")
    workflow.add_edge("savings", "critic")
    workflow.add_edge("critic", "report")
    workflow.add_edge("report", END)

    return workflow.compile()


FINANCE_GRAPH = _build_graph()


def run_finance_pipeline(
    job_id: str,
    raw_text: str,
    currency: str = "TRY",
    budgets_by_category: dict[str, int] | None = None,
    provider_name: str | None = None,
) -> AnalysisResultPayload:
    initial: GraphState = {
        "job_id": job_id,
        "raw_text": raw_text,
        "currency": currency,
        "provider_name": provider_name,
        "budgets_by_category": budgets_by_category or {},
        "traces": [],
    }
    final_state: dict[str, Any] = FINANCE_GRAPH.invoke(initial)
    return AnalysisResultPayload(
        job_id=job_id,
        status=final_state.get("status", "completed"),
        currency=currency,
        extracted_items=final_state.get("extracted_items", []),
        goals_detected=final_state.get("goals_detected", []),
        metrics=final_state.get("metrics"),
        insights=final_state.get("insights", []),
        risks=final_state.get("risks", []),
        recommendations=final_state.get("recommendations", []),
        clarification_questions=final_state.get("clarification_questions", []),
        quality=final_state.get("quality"),
        executive_summary=final_state.get("executive_summary", ""),
        agent_traces=final_state.get("traces", []),
        prompt_injection_blocked=bool(final_state.get("prompt_injection_blocked", False)),
    )
