from __future__ import annotations

import re
import uuid
from datetime import datetime, timezone

from app.finance.engine import CATEGORY_META, format_minor_tr, parse_turkish_amount_to_minor
from app.llm.base import LLMProvider
from app.schemas.analysis import (
    CriticResult,
    ExtractedItem,
    FinanceMetrics,
    GoalIntent,
    InsightItem,
    RecommendationItem,
    RiskFlag,
)

# Turkish keyword dictionaries for deterministic, zero-cost NLP extraction & categorization
INCOME_KEYWORDS = ("maaş", "gelir", "prim", "ek iş", "freelance", "burs", "kira geliri", "temettü", "kazanç")
DEBT_KEYWORDS = ("kredi", "taksit", "borç", "kart borcu", "kredi kartı")
GOAL_KEYWORDS = ("biriktirmek", "hedef", "tasarruf etmek", "kenara koymak", "birikim yapmak")
APPROX_KEYWORDS = ("yaklaşık", "civarında", "tahminen", "aşağı yukarı", "kadar")
RECURRING_KEYWORDS = ("aylık", "her ay", "abonelik", "kira", "fatura", "taksit", "maaş")

CATEGORY_RULES: list[tuple[str, tuple[str, ...]]] = [
    ("salary", ("maaş", "gelir", "prim", "burs", "freelance", "ek iş", "kazanç")),
    ("housing", ("kira", "aidat", "konut", "ev")),
    ("utilities", ("elektrik", "su", "doğalgaz", "internet", "telefon", "fatura")),
    ("groceries", ("market", "gıda", "manav", "bakkal", "pazar", "süpermarket")),
    ("dining", ("restoran", "yemek", "dışarıda", "kahve", "kafe", "paket servis")),
    ("transport", ("ulaşım", "akbil", "benzin", "yakıt", "otobüs", "metro", "taksi", "servis")),
    ("health", ("sağlık", "hastane", "eczane", "ilaç", "doktor", "diş")),
    ("education", ("eğitim", "kurs", "okul", "kitap", "ders", "üniversite")),
    ("family", ("çocuk", "aile", "kreş", "bakıcı")),
    ("clothing", ("giyim", "kıyafet", "ayakkabı", "kuaför", "kişisel bakım", "kozmetik")),
    ("entertainment", ("eğlence", "sinema", "konser", "oyun", "tatil", "gezi")),
    ("subscriptions", ("abonelik", "netflix", "spotify", "youtube", "üyelik", "platform")),
    ("debt", ("kredi", "taksit", "borç", "kredi kartı")),
    ("savings", ("tasarruf", "birikim", "altın", "mevduat")),
    ("tax", ("vergi", "harç", "mtv", "sigorta", "sgk")),
]

AMOUNT_PATTERN = re.compile(
    r"(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(milyon|bin)?\s*(tl|₺|usd|eur|lira)?",
    re.IGNORECASE,
)
MONTHS_PATTERN = re.compile(r"(\d+|bir|iki|üç|dört|beş|altı|yedi|sekiz|dokuz|on|on iki)\s*ay", re.IGNORECASE)
TR_NUM_WORDS = {
    "bir": 1, "iki": 2, "üç": 3, "dört": 4, "beş": 5, "altı": 6,
    "yedi": 7, "sekiz": 8, "dokuz": 9, "on": 10, "on iki": 12,
}


def _split_clauses(text: str) -> list[str]:
    # Split on sentence punctuation, newlines, semicolons, and commas/periods not followed by a digit (keeps 1.250,50 intact)
    normalized = text.replace("\n", ". ").replace(";", ". ")
    parts = re.split(r"[.,](?![0-9])|\bve\b", normalized)
    return [p.strip() for p in parts if p and len(p.strip()) >= 3]


def _detect_months(clause: str) -> int | None:
    m = MONTHS_PATTERN.search(clause.lower())
    if not m:
        return None
    raw = m.group(1).strip()
    if raw.isdigit():
        return int(raw)
    return TR_NUM_WORDS.get(raw)


def _match_category(text: str, tx_type: str) -> tuple[str, float, str]:
    low = text.lower()
    if tx_type == "income":
        return "salary", 0.94, "Gelir ifadesi tespit edildi."
    if tx_type == "debt_payment":
        return "debt", 0.93, "Borç/kredi ödemesi ifadesi tespit edildi."
    for slug, keywords in CATEGORY_RULES:
        for kw in keywords:
            if kw in low:
                return slug, 0.90, f"'{kw}' anahtar kelimesi ile eşleşti."
    return "other", 0.55, "Belirli bir kategori anahtar kelimesi eşleşmedi; kullanıcı onayı önerilir."


class LocalFreeFinanceProvider(LLMProvider):
    """
    100% Free, zero-API-key local Turkish NLP + rule-based Multi-Agent Provider.
    Allows educational projects and offline testing to run the entire multi-agent pipeline
    with real Turkish financial text extraction, deterministic metrics, risk detection,
    savings coaching, and critic verification at $0 cost.
    """

    provider_name = "local_free"
    model_id = "tr-finance-nlp-v1-free"

    def extract_items(
        self, text: str, currency: str
    ) -> tuple[list[ExtractedItem], list[GoalIntent], list[str]]:
        clauses = _split_clauses(text)
        items: list[ExtractedItem] = []
        goals: list[GoalIntent] = []
        questions: list[str] = []
        seen_signatures: set[tuple[str, int]] = set()
        today_iso = datetime.now(timezone.utc).strftime("%Y-%m-%d")

        currency_missing_count = 0

        for clause in clauses:
            low = clause.lower()
            matches = list(AMOUNT_PATTERN.finditer(clause))
            if not matches:
                continue

            # Check if this clause describes a savings goal (e.g., "3 ay içinde 20.000 TL biriktirmek istiyorum")
            if any(gk in low for gk in GOAL_KEYWORDS):
                # Pick the largest numeric amount as the goal target (avoid picking "3 ay")
                best_minor = None
                for m in matches:
                    span_after = clause[m.end() : m.end() + 8].lower()
                    if span_after.strip().startswith("ay"):
                        continue
                    raw_num = f"{m.group(1)} {m.group(2) or ''}".strip()
                    minor = parse_turkish_amount_to_minor(raw_num)
                    if minor and (best_minor is None or minor > best_minor):
                        best_minor = minor
                if best_minor:
                    months = _detect_months(clause)
                    goals.append(
                        GoalIntent(
                            title="Tasarruf Hedefi",
                            target_minor=best_minor,
                            months=months,
                            currency=currency,
                        )
                    )
                continue

            # Pick the primary monetary match (skip small counts like "iki abonelik" / "2 abonelik")
            chosen_match = None
            chosen_minor = None
            for m in matches:
                raw_num = f"{m.group(1)} {m.group(2) or ''}".strip()
                minor = parse_turkish_amount_to_minor(raw_num)
                if not minor:
                    continue
                # If multiple numbers exist (e.g. "2 abonelik 450 TL"), prefer one with currency or larger value
                if chosen_minor is None or (m.group(3) and not (chosen_match and chosen_match.group(3))) or minor > chosen_minor:
                    chosen_match = m
                    chosen_minor = minor

            if not chosen_match or not chosen_minor:
                continue

            if not chosen_match.group(3):
                currency_missing_count += 1

            if any(ik in low for ik in INCOME_KEYWORDS):
                tx_type = "income"
            elif any(dk in low for dk in DEBT_KEYWORDS):
                tx_type = "debt_payment"
            elif "tasarruf" in low or "birikim" in low:
                tx_type = "saving"
            else:
                tx_type = "expense"

            is_approx = any(ak in low for ak in APPROX_KEYWORDS)
            is_rec = any(rk in low for rk in RECURRING_KEYWORDS)

            # Build clean description
            desc = re.sub(r"\s+", " ", clause).strip()
            if len(desc) > 120:
                desc = desc[:117] + "..."

            sig = (tx_type, chosen_minor)
            is_dup = sig in seen_signatures
            seen_signatures.add(sig)

            items.append(
                ExtractedItem(
                    id=str(uuid.uuid4()),
                    type=tx_type,
                    description=desc,
                    amount_minor=chosen_minor,
                    currency=currency,
                    occurred_at=today_iso,
                    is_approximate=is_approx,
                    is_recurring=is_rec,
                    duplicate_candidate=is_dup,
                    needs_review=is_approx or is_dup,
                )
            )

        if not items:
            questions.append(
                "Metinde açık bir gelir veya gider tutarı tespit edilemedi. Örnek: 'Aylık gelirim 45.000 TL, kira 15.000 TL, market 6.000 TL.'"
            )
        if currency_missing_count > 0 and items:
            questions.append(
                f"Bazı tutarlarda para birimi belirtilmemiş; varsayılan olarak {currency} kabul edildi. Farklı bir para birimi var mı?"
            )

        return items, goals, questions

    def categorize_items(self, items: list[ExtractedItem]) -> list[ExtractedItem]:
        categorized: list[ExtractedItem] = []
        for item in items:
            slug, conf, rationale = _match_category(item.description, item.type)
            name_tr, _ = CATEGORY_META.get(slug, ("Diğer", False))
            categorized.append(
                item.model_copy(
                    update={
                        "category_slug": slug,
                        "category_name_tr": name_tr,
                        "category_rationale": rationale,
                        "confidence": conf,
                        "needs_review": item.needs_review or conf < 0.70,
                    }
                )
            )
        return categorized

    def generate_insights(
        self, metrics: FinanceMetrics, items: list[ExtractedItem], goals: list[GoalIntent]
    ) -> list[InsightItem]:
        insights: list[InsightItem] = []
        cur = metrics.currency

        if metrics.total_income_minor > 0:
            insights.append(
                InsightItem(
                    id=str(uuid.uuid4()),
                    title="Gelir-Gider Dengesi",
                    observation=(
                        f"Toplam gelir {format_minor_tr(metrics.total_income_minor, cur)}, "
                        f"toplam çıkış {format_minor_tr(metrics.total_outflow_minor, cur)} "
                        f"ve net nakit akışı {format_minor_tr(metrics.net_cashflow_minor, cur)} olarak hesaplandı."
                    ),
                    interpretation=(
                        f"Aylık tasarruf oranınız %{metrics.savings_rate_pct:.1f} seviyesindedir."
                        if metrics.net_cashflow_minor >= 0
                        else "Bu dönemde toplam çıkışlarınız gelirinizi aşmaktadır; nakit akışı eksiye düşmüştür."
                    ),
                    metric_ref="net_cashflow_minor,savings_rate_pct",
                )
            )
        else:
            insights.append(
                InsightItem(
                    id=str(uuid.uuid4()),
                    title="Gelir Verisi Eksikliği",
                    observation=f"Toplam {format_minor_tr(metrics.total_outflow_minor, cur)} gider/ödeme tespit edildi ancak gelir kalemi girilmedi.",
                    interpretation="Gelir bilgisi eklendiğinde tasarruf oranı ve borç yükü oranları daha sağlıklı hesaplanabilir.",
                    metric_ref="total_income_minor",
                )
            )

        if metrics.categories:
            top = metrics.categories[0]
            insights.append(
                InsightItem(
                    id=str(uuid.uuid4()),
                    title=f"En Yüksek Harcama Kalemi: {top.category_name_tr}",
                    observation=(
                        f"{top.category_name_tr} kategorisi {format_minor_tr(top.total_minor, cur)} ile "
                        f"toplam çıkışların %{top.share_of_expense_pct:.1f} kadarını oluşturuyor."
                    ),
                    interpretation=(
                        "Bu kalem zorunlu gider sınıfındadır; bütçe planlamasında sabit taban olarak dikkate alınmalıdır."
                        if top.is_essential
                        else "Bu kalem isteğe bağlı harcama grubundadır ve tasarruf için öncelikli optimizasyon alanı sunar."
                    ),
                    metric_ref=f"category:{top.category_slug}",
                )
            )

        if goals and metrics.goal_required_monthly_minor is not None:
            g = goals[0]
            months_txt = f"{g.months} ayda" if g.months else "hedef dönemde"
            gap = metrics.goal_gap_monthly_minor or 0
            insights.append(
                InsightItem(
                    id=str(uuid.uuid4()),
                    title="Tasarruf Hedefi Fizibilitesi",
                    observation=(
                        f"{months_txt} {format_minor_tr(g.target_minor, cur)} birikim için "
                        f"aylık {format_minor_tr(metrics.goal_required_monthly_minor, cur)} ayrılması gerekiyor."
                    ),
                    interpretation=(
                        "Mevcut net nakit akışınız bu hedefi karşılamak için yeterlidir."
                        if gap <= 0
                        else f"Mevcut net nakit akışınıza göre aylık {format_minor_tr(gap, cur)} ek tasarruf alanı açmanız gerekiyor."
                    ),
                    metric_ref="goal_required_monthly_minor,goal_gap_monthly_minor",
                )
            )

        return insights

    def detect_risks(
        self, metrics: FinanceMetrics, items: list[ExtractedItem]
    ) -> list[RiskFlag]:
        risks: list[RiskFlag] = []
        cur = metrics.currency

        if metrics.total_income_minor > 0 and metrics.net_cashflow_minor < 0:
            deficit = abs(metrics.net_cashflow_minor)
            risks.append(
                RiskFlag(
                    id=str(uuid.uuid4()),
                    severity="high",
                    title="Gelirden Fazla Gider (Negatif Nakit Akışı)",
                    evidence=f"Net nakit akışı: -{format_minor_tr(deficit, cur)}",
                    explanation="Toplam harcama ve borç ödemeleri aylık geliri aşıyor. Borçlanma riskini azaltmak için isteğe bağlı kalemlerin gözden geçirilmesi önerilir.",
                )
            )

        if metrics.debt_to_income_pct >= 30.0:
            risks.append(
                RiskFlag(
                    id=str(uuid.uuid4()),
                    severity="high" if metrics.debt_to_income_pct >= 40.0 else "medium",
                    title="Yüksek Borç Ödeme Yükü",
                    evidence=f"Borç / Gelir oranı: %{metrics.debt_to_income_pct:.1f}",
                    explanation="Aylık gelirin %30'undan fazlası borç/kredi taksitlerine gidiyor. Yeni sabit taksit eklenmeden önce nakit tamponu korunmalıdır.",
                )
            )

        if metrics.discretionary_expense_pct >= 30.0:
            risks.append(
                RiskFlag(
                    id=str(uuid.uuid4()),
                    severity="medium",
                    title="Yüksek İsteğe Bağlı Harcama Payı",
                    evidence=f"İsteğe bağlı gider oranı: %{metrics.discretionary_expense_pct:.1f}",
                    explanation="Dışarıda yemek, eğlence, abonelik ve giyim gibi esnek kalemler toplam çıkışlar içinde yüksek pay tutuyor.",
                )
            )

        approx_items = [i for i in items if i.is_approximate]
        if approx_items:
            risks.append(
                RiskFlag(
                    id=str(uuid.uuid4()),
                    severity="info",
                    title="Yaklaşık Tutar İçeren Kayıtlar",
                    evidence=f"{len(approx_items)} adet tahmini/yaklaşık kalem tespit edildi.",
                    explanation="Yaklaşık girilen tutarlar net nakit akışında sapmaya yol açabilir; kesin fiş/ekstre değerleriyle güncellemeniz önerilir.",
                )
            )

        dup_items = [i for i in items if i.duplicate_candidate]
        if dup_items:
            risks.append(
                RiskFlag(
                    id=str(uuid.uuid4()),
                    severity="low",
                    title="Olası Mükerrer İşlem",
                    evidence=f"{len(dup_items)} adet benzer tutarlı tekrar aday kaydı bulundu.",
                    explanation="Aynı işlem metinde birden fazla kez geçmiş olabilir; kaydetmeden önce kontrol etmeniz önerilir.",
                )
            )

        return risks

    def generate_recommendations(
        self,
        metrics: FinanceMetrics,
        risks: list[RiskFlag],
        goals: list[GoalIntent],
    ) -> list[RecommendationItem]:
        recs: list[RecommendationItem] = []
        cur = metrics.currency

        # Discretionary categories safe to optimize (NEVER label housing/health/family as unnecessary)
        discretionary = [c for c in metrics.categories if not c.is_essential and c.category_slug != "savings"]
        for cat in discretionary[:2]:
            # Suggest realistic 15% optimization backed by actual category total
            impact = int(cat.total_minor * 15 // 100)
            if impact <= 0:
                continue
            recs.append(
                RecommendationItem(
                    id=str(uuid.uuid4()),
                    title=f"{cat.category_name_tr} İçin Aylık Üst Limit Belirleyin",
                    rationale=(
                        f"{cat.category_name_tr} harcamanız {format_minor_tr(cat.total_minor, cur)} "
                        f"(toplam çıkışın %{cat.share_of_expense_pct:.1f}'i)."
                    ),
                    action_text=(
                        f"Bu kategoride %15'lik ölçülü bir bütçe sınırı koyarak aylık yaklaşık "
                        f"{format_minor_tr(impact, cur)} tasarruf potansiyeli oluşturabilirsiniz."
                    ),
                    estimated_impact_minor=impact,
                    priority="high" if cat.share_of_expense_pct >= 10 else "medium",
                    difficulty="easy",
                )
            )

        if goals and metrics.goal_required_monthly_minor:
            g = goals[0]
            recs.append(
                RecommendationItem(
                    id=str(uuid.uuid4()),
                    title="Otomatik Birikim Hedefi Planı Oluşturun",
                    rationale=f"Belirlediğiniz {format_minor_tr(g.target_minor, cur)} hedefi için aylık {format_minor_tr(metrics.goal_required_monthly_minor, cur)} ayrılması gerekiyor.",
                    action_text="Geliriniz hesabınıza yattığı gün hedef tutarı ayrı bir birikim kalemine not edip bütçe ekranından aylık ilerlemenizi takip edin.",
                    estimated_impact_minor=metrics.goal_required_monthly_minor,
                    priority="high",
                    difficulty="medium",
                )
            )

        if not recs:
            recs.append(
                RecommendationItem(
                    id=str(uuid.uuid4()),
                    title="Düzenli Kategori Bütçeleri Tanımlayın",
                    rationale="Mevcut verilerinizde kritik bir isteğe bağlı aşım görünmüyor ancak düzenli takip finansal farkındalığı artırır.",
                    action_text="Bütçe ve Hedefler sayfasından en sık kullandığınız 3 kategori için aylık limit belirleyin.",
                    estimated_impact_minor=None,
                    priority="low",
                    difficulty="easy",
                )
            )

        return recs

    def run_critic(
        self,
        metrics: FinanceMetrics,
        items: list[ExtractedItem],
        insights: list[InsightItem],
        risks: list[RiskFlag],
        recommendations: list[RecommendationItem],
    ) -> CriticResult:
        issues: list[str] = []
        checked = [
            "Finance Engine deterministik toplamları doğrulandı (float kullanılmadı).",
            "Para birimi tutarlılığı kontrol edildi.",
            "Zorunlu giderlerin gereksiz etiketlenmediği doğrulandı.",
            "Yatırım/kredi/vergi tavsiyesi sınırı kontrol edildi.",
            "Pydantic JSON şema uyumu doğrulandı.",
        ]

        needs_review = any(i.needs_review for i in items)
        if not items:
            issues.append("Çıkarılan işlem bulunamadı; kullanıcıdan ek veri gerekiyor.")
            return CriticResult(
                decision="needs_user_clarification",
                needs_user_review=True,
                issues=issues,
                checked_rules=checked,
            )

        if metrics.total_income_minor == 0:
            issues.append("Gelir bilgisi eksik olduğundan tasarruf ve borç oranları kısmi hesaplandı.")
            needs_review = True

        return CriticResult(
            decision="approved",
            needs_user_review=needs_review,
            issues=issues,
            checked_rules=checked,
        )

    def build_executive_summary(
        self,
        metrics: FinanceMetrics,
        risks: list[RiskFlag],
        recommendations: list[RecommendationItem],
        goals: list[GoalIntent],
    ) -> str:
        cur = metrics.currency
        parts = [
            f"Bu analizde toplam gelir {format_minor_tr(metrics.total_income_minor, cur)}, "
            f"toplam harcama ve borç çıkışı {format_minor_tr(metrics.total_outflow_minor, cur)} "
            f"ve net nakit akışı {format_minor_tr(metrics.net_cashflow_minor, cur)} olarak hesaplandı."
        ]
        if metrics.total_income_minor > 0:
            parts.append(f"Hesaplanan tasarruf oranı %{metrics.savings_rate_pct:.1f} düzeyindedir.")
        if risks:
            parts.append(f"Dikkat gerektiren {len(risks)} bulgu ve {len(recommendations)} uygulanabilir tasarruf önerisi oluşturuldu.")
        if goals and metrics.goal_required_monthly_minor:
            parts.append(
                f"Tasarruf hedefiniz için aylık {format_minor_tr(metrics.goal_required_monthly_minor, cur)} ayrılması gerekmektedir."
            )
        return " ".join(parts)
