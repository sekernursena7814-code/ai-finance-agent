from app.finance.engine import (
    compute_finance_metrics,
    format_minor_tr,
    parse_turkish_amount_to_minor,
)
from app.schemas.analysis import ExtractedItem, GoalIntent


def test_parse_turkish_amounts():
    assert parse_turkish_amount_to_minor("52.000 TL") == 5_200_000
    assert parse_turkish_amount_to_minor("1.250,50 TL") == 125_050
    assert parse_turkish_amount_to_minor("5 bin") == 500_000
    assert parse_turkish_amount_to_minor("450") == 45_000
    assert parse_turkish_amount_to_minor("-100") is None
    assert parse_turkish_amount_to_minor("") is None


def test_format_minor_tr():
    assert format_minor_tr(5_200_000, "TRY") == "52.000 TL"
    assert format_minor_tr(125_050, "TRY") == "1.250,50 TL"
    assert format_minor_tr(-50_000, "TRY") == "-500 TL"


def test_deterministic_finance_engine_exact_math():
    items = [
        ExtractedItem(id="1", type="income", description="Maaş", amount_minor=5_200_000, category_slug="salary"),
        ExtractedItem(id="2", type="expense", description="Kira", amount_minor=1_500_000, category_slug="housing"),
        ExtractedItem(id="3", type="expense", description="Market", amount_minor=650_000, category_slug="groceries"),
        ExtractedItem(id="4", type="expense", description="Dışarıda yemek", amount_minor=300_000, category_slug="dining"),
        ExtractedItem(id="5", type="debt_payment", description="Kredi", amount_minor=500_000, category_slug="debt"),
    ]
    goals = [GoalIntent(title="Birikim", target_minor=2_000_000, months=3, currency="TRY")]
    m = compute_finance_metrics(items=items, currency="TRY", goals=goals)

    assert m.total_income_minor == 5_200_000
    assert m.total_expense_minor == 2_450_000
    assert m.total_debt_payment_minor == 500_000
    assert m.total_outflow_minor == 2_950_000
    assert m.net_cashflow_minor == 2_250_000
    assert m.savings_rate_pct == 43.3
    assert m.debt_to_income_pct == 9.6
    assert m.goal_required_monthly_minor == 666_667
    assert m.goal_gap_monthly_minor < 0  # net cashflow covers goal


def test_zero_income_no_division_by_zero():
    items = [
        ExtractedItem(id="1", type="expense", description="Market", amount_minor=500_000, category_slug="groceries"),
    ]
    m = compute_finance_metrics(items=items, currency="TRY")
    assert m.total_income_minor == 0
    assert m.net_cashflow_minor == -500_000
    assert m.savings_rate_pct == 0.0
    assert m.debt_to_income_pct == 0.0
