from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path

from fpdf import FPDF

from app.config import REPORTS_DIR
from app.finance.engine import format_minor_tr
from app.schemas.analysis import AnalysisResultPayload

WINDOWS_FONT_REGULAR = Path(r"C:\Windows\Fonts\arial.ttf")
WINDOWS_FONT_BOLD = Path(r"C:\Windows\Fonts\arialbd.ttf")


def _safe_ascii_fallback(text: str) -> str:
    tr_map = str.maketrans("ğĞüÜşŞıİöÖçÇ", "gGuUsSiIoOcC")
    return text.translate(tr_map).encode("latin-1", errors="replace").decode("latin-1")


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

    pdf.set_y(40)
    pdf.set_text_color(15, 23, 42)

    # Executive Summary
    pdf.set_font(font_family, "B", 12)
    pdf.cell(0, 8, txt("1. Yönetici Özeti"), new_x="LMARGIN", new_y="NEXT")
    pdf.set_font(font_family, "", 10)
    pdf.multi_cell(0, 6, txt(result.executive_summary or "Özet bilgisi mevcut değil."))
    pdf.ln(3)

    # Deterministic Metrics Table
    if result.metrics:
        m = result.metrics
        cur = m.currency
        pdf.set_font(font_family, "B", 12)
        pdf.cell(0, 8, txt("2. Deterministik Finansal Metrikler (Finance Engine)"), new_x="LMARGIN", new_y="NEXT")
        pdf.set_font(font_family, "", 10)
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
            pdf.cell(95, 7, txt(f"  {label}"), border=1, fill=True)
            pdf.cell(90, 7, txt(f"  {val}"), border=1, new_x="LMARGIN", new_y="NEXT")
        pdf.ln(4)

        if m.categories:
            pdf.set_font(font_family, "B", 12)
            pdf.cell(0, 8, txt("3. Kategori Dağılımı"), new_x="LMARGIN", new_y="NEXT")
            pdf.set_font(font_family, "B", 9)
            pdf.set_fill_color(30, 58, 138)
            pdf.set_text_color(255, 255, 255)
            pdf.cell(75, 7, txt(" Kategori"), border=1, fill=True)
            pdf.cell(55, 7, txt(" Tutar"), border=1, fill=True)
            pdf.cell(55, 7, txt(" Gider Payı"), border=1, fill=True, new_x="LMARGIN", new_y="NEXT")
            pdf.set_text_color(15, 23, 42)
            pdf.set_font(font_family, "", 9)
            for c in m.categories:
                pdf.cell(75, 7, txt(f" {c.category_name_tr}"), border=1)
                pdf.cell(55, 7, txt(f" {format_minor_tr(c.total_minor, cur)}"), border=1)
                pdf.cell(55, 7, txt(f" %{c.share_of_expense_pct:.1f}"), border=1, new_x="LMARGIN", new_y="NEXT")
            pdf.ln(4)

    # Risks
    if result.risks:
        pdf.set_font(font_family, "B", 12)
        pdf.cell(0, 8, txt("4. Risk ve Dikkat Noktaları"), new_x="LMARGIN", new_y="NEXT")
        pdf.set_font(font_family, "", 10)
        for r in result.risks:
            pdf.multi_cell(0, 6, txt(f"- [{r.severity.upper()}] {r.title}: {r.evidence} — {r.explanation}"))
        pdf.ln(3)

    # Recommendations
    if result.recommendations:
        pdf.set_font(font_family, "B", 12)
        pdf.cell(0, 8, txt("5. AI Tasarruf Önerileri (Yapay Zekâ Tarafından Oluşturuldu)"), new_x="LMARGIN", new_y="NEXT")
        pdf.set_font(font_family, "", 10)
        for rec in result.recommendations:
            pdf.multi_cell(0, 6, txt(f"- {rec.title} ({rec.priority.upper()}): {rec.action_text}"))
        pdf.ln(4)

    # Legal Disclaimer
    pdf.set_fill_color(254, 243, 199)
    pdf.set_font(font_family, "B", 9)
    pdf.multi_cell(0, 5, txt(f"YASAL UYARI: {result.disclaimer}"), border=1, fill=True)

    pdf.output(str(out_path))
    return out_path
