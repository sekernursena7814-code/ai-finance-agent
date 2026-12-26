from __future__ import annotations

from collections import defaultdict
from decimal import ROUND_HALF_UP, Decimal

from app.db.database import DEFAULT_CATEGORIES
from app.schemas.analysis import CategoryBreakdown, ExtractedItem, FinanceMetrics, GoalIntent

CATEGORY_META: dict[str, tuple[str, bool]] = {
    slug: (name_tr, bool(is_essential)) for slug, name_tr, _kind, _color, is_essential in DEFAULT_CATEGORIES
}


def _pct(numerator: int, denominator: int) -> float:
    if denominator <= 0:
        return 0.0
    val = (Decimal(numerator) * Decimal(100) / Decimal(denominator)).quantize(
        Decimal("0.1"), rounding=ROUND_HALF_UP
    )
    return float(val)


def format_minor_tr(amount_minor: int, currency: str = "TRY") -> str:
    """Formats minor unit integer (kuruş) as Turkish currency string without floats."""
    sign = "-" if amount_minor < 0 else ""
    abs_val = abs(amount_minor)
    major = abs_val // 100
    minor = abs_val % 100
    major_str = f"{major:,}".replace(",", ".")
    symbol = {"TRY": "TL", "USD": "$", "EUR": "€"}.get(currency, currency)
    if minor == 0:
        return f"{sign}{major_str} {symbol}"
    return f"{sign}{major_str},{minor:02d} {symbol}"


def parse_turkish_amount_to_minor(raw: str) -> int | None:
    """Parses Turkish number formats (e.g. '52.000', '1.250,50', '5 bin') to minor integer units (kuruş)."""
    cleaned = raw.strip().lower().replace("tl", "").replace("₺", "").replace("usd", "").replace("eur", "").strip()
    multiplier = Decimal(1)
    if "milyon" in cleaned:
        cleaned = cleaned.replace("milyon", "").strip()
        multiplier = Decimal(1_000_000)
    elif "bin" in cleaned:
        cleaned = cleaned.replace("bin", "").strip()
        multiplier = Decimal(1_000)

    cleaned = cleaned.replace(" ", "")
    if not cleaned:
        return None

    # Handle Turkish format: 1.250,50 -> 1250.50 ; 52.000 -> 52000 ; 1250,50 -> 1250.50
    if "," in cleaned and "." in cleaned:
        if cleaned.rfind(",") > cleaned.rfind("."):
            cleaned = cleaned.replace(".", "").replace(",", ".")
        else:
            cleaned = cleaned.replace(",", "")
    elif "," in cleaned:
        parts = cleaned.split(",")
        if len(parts) == 2 and len(parts[1]) <= 2:
            cleaned = cleaned.replace(",", ".")
        else:
            cleaned = cleaned.replace(",", "")
    elif "." in cleaned:
        parts = cleaned.split(".")
        # If last group has 3 digits (e.g. 52.000 or 1.200.000), dots are thousand separators
        if len(parts[-1]) == 3 and all(p.isdigit() for p in parts):
            cleaned = "".join(parts)

    try:
        dec = Decimal(cleaned) * multiplier
        if dec <= 0:
            return None
        minor = (dec * Decimal(100)).quantize(Decimal("1"), rounding=ROUND_HALF_UP)
        return int(minor)
    except Exception:
        return None


def compute_finance_metrics(
    items: list[ExtractedItem],
    currency: str = "TRY",
    budgets_by_category: dict[str, int] | None = None,
    goals: list[GoalIntent] | None = None,
) -> FinanceMetrics:
    """
    100% deterministic financial calculation engine.
    NEVER uses binary float for monetary summation; operates strictly on integer minor units & Decimal.
    """
    budgets_by_category = budgets_by_category or {}
    goals = goals or []

    total_income = 0
    total_expense = 0
    total_debt = 0
    total_saving = 0
    category_totals: dict[str, int] = defaultdict(int)

    for item in items:
        if item.type == "income":
            total_income += item.amount_minor
        elif item.type == "expense":
            total_expense += item.amount_minor
            category_totals[item.category_slug] += item.amount_minor
        elif item.type == "debt_payment":
            total_debt += item.amount_minor
            category_totals[item.category_slug or "debt"] += item.amount_minor
        elif item.type == "saving":
            total_saving += item.amount_minor
            category_totals[item.category_slug or "savings"] += item.amount_minor

    total_outflow = total_expense + total_debt
    net_cashflow = total_income - total_outflow

    # Savings rate: (net_cashflow + explicit savings) / total_income if income > 0
    effective_savings = max(0, net_cashflow) + total_saving
    savings_rate_pct = _pct(effective_savings, total_income) if total_income > 0 else 0.0
    debt_to_income_pct = _pct(total_debt, total_income) if total_income > 0 else 0.0

    essential_minor = 0
    discretionary_minor = 0
    categories_out: list[CategoryBreakdown] = []

    for slug, cat_total in sorted(category_totals.items(), key=lambda kv: kv[1], reverse=True):
        name_tr, is_essential = CATEGORY_META.get(slug, ("Diğer", False))
        if slug != "savings":
            if is_essential:
                essential_minor += cat_total
            else:
                discretionary_minor += cat_total

        budget_limit = budgets_by_category.get(slug)
        budget_variance = (cat_total - budget_limit) if budget_limit is not None else None

        categories_out.append(
            CategoryBreakdown(
                category_slug=slug,
                category_name_tr=name_tr,
                total_minor=cat_total,
                share_of_expense_pct=_pct(cat_total, total_outflow) if total_outflow > 0 else 0.0,
                share_of_income_pct=_pct(cat_total, total_income) if total_income > 0 else 0.0,
                is_essential=is_essential,
                budget_limit_minor=budget_limit,
                budget_variance_minor=budget_variance,
            )
        )

    essential_pct = _pct(essential_minor, total_outflow) if total_outflow > 0 else 0.0
    discretionary_pct = _pct(discretionary_minor, total_outflow) if total_outflow > 0 else 0.0

    # Goal monthly requirement calculation
    goal_req_monthly: int | None = None
    goal_gap_monthly: int | None = None
    if goals:
        primary_goal = goals[0]
        months = primary_goal.months if (primary_goal.months and primary_goal.months > 0) else 1
        req_dec = (Decimal(primary_goal.target_minor) / Decimal(months)).quantize(
            Decimal("1"), rounding=ROUND_HALF_UP
        )
        goal_req_monthly = int(req_dec)
        goal_gap_monthly = goal_req_monthly - max(0, net_cashflow)

    return FinanceMetrics(
        currency=currency,
        total_income_minor=total_income,
        total_expense_minor=total_expense,
        total_debt_payment_minor=total_debt,
        total_saving_minor=total_saving,
        total_outflow_minor=total_outflow,
        net_cashflow_minor=net_cashflow,
        savings_rate_pct=savings_rate_pct,
        debt_to_income_pct=debt_to_income_pct,
        essential_expense_pct=essential_pct,
        discretionary_expense_pct=discretionary_pct,
        goal_required_monthly_minor=goal_req_monthly,
        goal_gap_monthly_minor=goal_gap_monthly,
        categories=categories_out,
    )
