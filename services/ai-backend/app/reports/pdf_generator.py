from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path

from fpdf import FPDF

from app.config import REPORTS_DIR
from app.finance.engine import format_minor_tr
from app.schemas.analysis import AnalysisResultPayload, FinanceMetrics

WINDOWS_FONT_REGULAR = Path(r"C:\Windows\Fonts\arial.ttf")
WINDOWS_FONT_BOLD = Path(r"C:\Windows\Fonts\arialbd.ttf")

CHART_PALETTE = [
    (30, 58, 138),   # Dark Navy
    (37, 99, 235),   # Blue
    (14, 165, 233),  # Sky
    (16, 185, 129),  # Emerald
    (245, 158, 11),  # Amber
    (139, 92, 246),  # Violet
    (236, 72, 153),  # Pink
]


def _safe_ascii_fallback(text: str) -> str:
    tr_map = str.maketrans("ğĞüÜşŞıİöÖçÇ", "gGuUsSiIoOcC")
    return text.translate(tr_map).encode("latin-1", errors="replace").decode("latin-1")


def _draw_cashflow_bar_chart(
    pdf: FPDF,
    metrics: FinanceMetrics,
    font_family: str,
    txt,
) -> None:
    """Draws a crisp vector vertical bar chart comparing Income, Outflow, and Net Cashflow."""
    if pdf.get_y() > 215:
        pdf.add_page()

    pdf.set_font(font_family, "B", 11)
    pdf.set_text_color(15, 23, 42)
    pdf.cell(0, 7, txt("Grafik 1: Gelir, Gider & Borç ve Net Nakit Akışı"), new_x="LMARGIN", new_y="NEXT")

    chart_x = 16
    chart_y = pdf.get_y() + 3
    chart_w = 178
    chart_h = 46

    # Background panel
    pdf.set_fill_color(248, 250, 252)
    pdf.set_draw_color(226, 232, 240)
    pdf.rect(chart_x, chart_y, chart_w, chart_h + 14, style="DF")

    bars = [
        ("Toplam Gelir", metrics.total_income_minor, (16, 185, 129)),
        ("Gider & Borç", metrics.total_outflow_minor, (37, 99, 235)),
        (
            "Net Nakit Akışı",
            metrics.net_cashflow_minor,
            (15, 23, 42) if metrics.net_cashflow_minor >= 0 else (220, 38, 38),
        ),
    ]
    max_val = max([abs(v) for _, v, _ in bars] + [1])
    base_y = chart_y + chart_h

    # Baseline
    pdf.set_draw_color(148, 163, 184)
    pdf.line(chart_x + 8, base_y, chart_x + chart_w - 8, base_y)

    bar_w = 34
    gap = (chart_w - 16 - bar_w * len(bars)) / (len(bars) + 1)

    for idx, (label, val, color) in enumerate(bars):
        bx = chart_x + 8 + gap * (idx + 1) + bar_w * idx
        h = max(3.0, (abs(val) / max_val) * (chart_h - 12))
        by = base_y - h
        pdf.set_fill_color(*color)
        pdf.rect(bx, by, bar_w, h, style="F")

        # Value label above bar
        pdf.set_font(font_family, "B", 8)
        pdf.set_text_color(15, 23, 42)
        pdf.set_xy(bx - 6, by - 5.5)
        pdf.cell(bar_w + 12, 5, txt(format_minor_tr(val, metrics.currency)), align="C")

        # Category label below axis
        pdf.set_font(font_family, "", 8.5)
        pdf.set_text_color(51, 65, 85)
        pdf.set_xy(bx - 6, base_y + 2)
        pdf.cell(bar_w + 12, 5, txt(label), align="C")

    pdf.set_y(chart_y + chart_h + 19)
    pdf.set_text_color(15, 23, 42)


def _draw_category_horizontal_chart(
    pdf: FPDF,
    metrics: FinanceMetrics,
    font_family: str,
    txt,
) -> None:
    """Draws a crisp vector horizontal bar chart for top spending categories."""
    cats = metrics.categories[:7]
    if not cats:
        return
    if pdf.get_y() > 210:
        pdf.add_page()

    pdf.set_font(font_family, "B", 11)
    pdf.set_text_color(15, 23, 42)
    pdf.cell(0, 7, txt("Grafik 2: Kategori Harcama Dağılımı"), new_x="LMARGIN", new_y="NEXT")

    start_y = pdf.get_y() + 2
    row_h = 8.5
    panel_h = len(cats) * row_h + 8
    pdf.set_fill_color(248, 250, 252)
    pdf.set_draw_color(226, 232, 240)
    pdf.rect(16, start_y, 178, panel_h, style="DF")

    max_val = max(c.total_minor for c in cats) or 1
    bar_max_w = 78.0

    for idx, c in enumerate(cats):
        y = start_y + 4 + idx * row_h
        # Name
        pdf.set_font(font_family, "", 8.5)
        pdf.set_text_color(30, 41, 59)
        pdf.set_xy(19, y)
        pdf.cell(46, 6, txt(c.category_name_tr[:24]))

        # Track + Fill bar
        pdf.set_fill_color(226, 232, 240)
        pdf.rect(67, y + 1.2, bar_max_w, 4.2, style="F")
        fill_w = max(2.0, (c.total_minor / max_val) * bar_max_w)
        pdf.set_fill_color(*CHART_PALETTE[idx % len(CHART_PALETTE)])
        pdf.rect(67, y + 1.2, fill_w, 4.2, style="F")

        # Value & percentage
        pdf.set_font(font_family, "B", 8)
        pdf.set_text_color(15, 23, 42)
        pdf.set_xy(147, y)
        pdf.cell(44, 6, txt(f"{format_minor_tr(c.total_minor, metrics.currency)} (%{c.share_of_expense_pct:.1f})"), align="R")

    pdf.set_y(start_y + panel_h + 5)
    pdf.set_text_color(15, 23, 42)


def generate_pdf_report(
    report_id: str,
    title: str,
    period_label: str,
    result: AnalysisResultPayload,
) -> Path:
    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    out_path = REPORTS_DIR / f"{report_id}.pdf"

    pdf = FPDF()
    pdf.set_auto_page_break(auto=True, margin=15)
    pdf.add_page()

    use_unicode = WINDOWS_FONT_REGULAR.exists() and WINDOWS_FONT_BOLD.exists()
    if use_unicode:
        pdf.add_font("TrFont", "", str(WINDOWS_FONT_REGULAR))
        pdf.add_font("TrFont", "B", str(WINDOWS_FONT_BOLD))
        font_family = "TrFont"
    else:
        font_family = "Helvetica"

    def txt(value: str) -> str:
        return value if use_unicode else _safe_ascii_fallback(value)

    # Header banner
    pdf.set_fill_color(15, 23, 42)  # Dark navy
    pdf.rect(0, 0, 210, 32, style="F")
    pdf.set_text_color(255, 255, 255)
    pdf.set_font(font_family, "B", 16)
    pdf.set_xy(12, 9)
    pdf.cell(0, 8, txt(f"AI Finance Agent - {title}"), new_x="LMARGIN", new_y="NEXT")
    pdf.set_font(font_family, "", 10)
    pdf.set_x(12)
    gen_date = datetime.now(timezone.utc).strftime("%d.%m.%Y %H:%M UTC")
    pdf.cell(0, 6, txt(f"Dönem: {period_label}  |  Para Birimi: {result.currency}  |  Oluşturulma: {gen_date}"))

    pdf.set_y(38)
    pdf.set_text_color(15, 23, 42)

    # Executive Summary
    pdf.set_font(font_family, "B", 12)
    pdf.cell(0, 7, txt("1. Yönetici Özeti"), new_x="LMARGIN", new_y="NEXT")
    pdf.set_font(font_family, "", 9.5)
    pdf.multi_cell(0, 5.5, txt(result.executive_summary or "Özet bilgisi mevcut değil."))
    pdf.ln(3)

    # Deterministic Metrics + Vector Charts
    if result.metrics:
        m = result.metrics
        cur = m.currency
        pdf.set_font(font_family, "B", 12)
        pdf.cell(0, 7, txt("2. Deterministik Finansal Metrikler ve Grafikler"), new_x="LMARGIN", new_y="NEXT")
        pdf.set_font(font_family, "", 9.5)
        rows = [
            ("Toplam Gelir", format_minor_tr(m.total_income_minor, cur)),
            ("Toplam Gider", format_minor_tr(m.total_expense_minor, cur)),
            ("Toplam Borç / Kredi Ödemesi", format_minor_tr(m.total_debt_payment_minor, cur)),
            ("Net Nakit Akışı", format_minor_tr(m.net_cashflow_minor, cur)),
            ("Tasarruf Oranı", f"%{m.savings_rate_pct:.1f}"),
            ("Borç / Gelir Oranı", f"%{m.debt_to_income_pct:.1f}"),
        ]
        for label, val in rows:
            pdf.set_fill_color(241, 245, 249)
            pdf.cell(95, 6.5, txt(f"  {label}"), border=1, fill=True)
            pdf.cell(90, 6.5, txt(f"  {val}"), border=1, new_x="LMARGIN", new_y="NEXT")
        pdf.ln(4)

        # Embedded Vector Charts
        _draw_cashflow_bar_chart(pdf, m, font_family, txt)
        _draw_category_horizontal_chart(pdf, m, font_family, txt)

    # Risks
    if result.risks:
        if pdf.get_y() > 235:
            pdf.add_page()
        pdf.set_font(font_family, "B", 12)
        pdf.cell(0, 7, txt("3. Risk ve Dikkat Noktaları"), new_x="LMARGIN", new_y="NEXT")
        pdf.set_font(font_family, "", 9.5)
        for r in result.risks:
            pdf.multi_cell(0, 5.5, txt(f"- [{r.severity.upper()}] {r.title}: {r.evidence} — {r.explanation}"))
        pdf.ln(3)

    # Recommendations
    if result.recommendations:
        if pdf.get_y() > 235:
            pdf.add_page()
        pdf.set_font(font_family, "B", 12)
        pdf.cell(0, 7, txt("4. AI Tasarruf Önerileri (Yapay Zekâ Tarafından Oluşturuldu)"), new_x="LMARGIN", new_y="NEXT")
        pdf.set_font(font_family, "", 9.5)
        for rec in result.recommendations:
            pdf.multi_cell(0, 5.5, txt(f"- {rec.title} ({rec.priority.upper()}): {rec.action_text}"))
        pdf.ln(4)

    # Legal Disclaimer
    pdf.set_fill_color(254, 243, 199)
    pdf.set_font(font_family, "B", 8.5)
    pdf.multi_cell(0, 5, txt(f"YASAL UYARI: {result.disclaimer}"), border=1, fill=True)

    pdf.output(str(out_path))
    return out_path
