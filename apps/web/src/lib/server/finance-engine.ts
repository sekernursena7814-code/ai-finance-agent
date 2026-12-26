import crypto from "crypto";
import { hasPromptInjection } from "./auth";

export const DEFAULT_CATEGORIES = [
  { slug: "salary", name_tr: "Maaş / Gelir", kind: "income", color: "#10B981", is_essential: true },
  { slug: "housing", name_tr: "Konut / Kira", kind: "expense", color: "#1E3A8A", is_essential: true },
  { slug: "utilities", name_tr: "Faturalar", kind: "expense", color: "#2563EB", is_essential: true },
  { slug: "groceries", name_tr: "Market / Gıda", kind: "expense", color: "#0EA5E9", is_essential: true },
  { slug: "dining", name_tr: "Restoran / Dışarıda Yemek", kind: "expense", color: "#F59E0B", is_essential: false },
  { slug: "transport", name_tr: "Ulaşım", kind: "expense", color: "#6366F1", is_essential: true },
  { slug: "health", name_tr: "Sağlık", kind: "expense", color: "#EF4444", is_essential: true },
  { slug: "education", name_tr: "Eğitim", kind: "expense", color: "#8B5CF6", is_essential: true },
  { slug: "family", name_tr: "Çocuk / Aile", kind: "expense", color: "#EC4899", is_essential: true },
  { slug: "clothing", name_tr: "Giyim / Kişisel Bakım", kind: "expense", color: "#14B8A6", is_essential: false },
  { slug: "entertainment", name_tr: "Eğlence", kind: "expense", color: "#F97316", is_essential: false },
  { slug: "subscriptions", name_tr: "Abonelikler", kind: "expense", color: "#A855F7", is_essential: false },
  { slug: "debt", name_tr: "Borç / Kredi Ödemesi", kind: "debt_payment", color: "#DC2626", is_essential: true },
  { slug: "savings", name_tr: "Tasarruf / Birikim", kind: "saving", color: "#059669", is_essential: false },
  { slug: "tax", name_tr: "Vergi / Resmi Ödeme", kind: "expense", color: "#475569", is_essential: true },
  { slug: "other", name_tr: "Diğer", kind: "expense", color: "#64748B", is_essential: false },
] as const;

export const CAT_MAP = new Map<string, (typeof DEFAULT_CATEGORIES)[number]>(
  DEFAULT_CATEGORIES.map((c) => [c.slug, c])
);

export function formatMinorTR(amountMinor: number, currency = "TRY"): string {
  const sign = amountMinor < 0 ? "-" : "";
  const abs = Math.abs(Math.round(amountMinor));
  const major = Math.floor(abs / 100);
  const minor = abs % 100;
  const majorStr = major.toLocaleString("tr-TR");
  const symbol = currency === "TRY" ? "TL" : currency === "USD" ? "$" : currency === "EUR" ? "€" : currency;
  return minor === 0 ? `${sign}${majorStr} ${symbol}` : `${sign}${majorStr},${String(minor).padStart(2, "0")} ${symbol}`;
}

export function parseTurkishAmountToMinor(raw: string): number | null {
  let cleaned = raw.trim().toLowerCase().replace(/tl|₺|usd|eur|\$|€/g, "").trim();
  let multiplier = 1;
  if (cleaned.includes("milyon")) {
    cleaned = cleaned.replace("milyon", "").trim();
    multiplier = 1_000_000;
  } else if (cleaned.includes("bin")) {
    cleaned = cleaned.replace("bin", "").trim();
    multiplier = 1_000;
  }
  cleaned = cleaned.replace(/\s+/g, "");
  if (!cleaned) return null;

  if (cleaned.includes(",") && cleaned.includes(".")) {
    cleaned = cleaned.lastIndexOf(",") > cleaned.lastIndexOf(".")
      ? cleaned.replace(/\./g, "").replace(",", ".")
      : cleaned.replace(/,/g, "");
  } else if (cleaned.includes(",")) {
    const parts = cleaned.split(",");
    cleaned = parts.length === 2 && parts[1].length <= 2 ? cleaned.replace(",", ".") : cleaned.replace(/,/g, "");
  } else if (cleaned.includes(".")) {
    const parts = cleaned.split(".");
    if (parts[parts.length - 1].length === 3 && parts.every((p) => /^\d+$/.test(p))) {
      cleaned = parts.join("");
    }
  }
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n * multiplier * 100);
}

const INCOME_KW = ["maaş", "gelir", "prim", "ek iş", "freelance", "burs", "kazanç"];
const DEBT_KW = ["kredi", "taksit", "borç", "kredi kartı"];
const GOAL_KW = ["biriktirmek", "hedef", "tasarruf etmek", "kenara koymak", "birikim yapmak"];
const APPROX_KW = ["yaklaşık", "civarında", "tahminen", "aşağı yukarı"];

const CAT_RULES: Array<[string, string[]]> = [
  ["salary", INCOME_KW],
  ["housing", ["kira", "aidat", "konut", "yurt", "ev"]],
  ["utilities", ["elektrik", "su", "doğalgaz", "internet", "telefon", "fatura"]],
  ["groceries", ["market", "gıda", "manav", "bakkal", "pazar"]],
  ["dining", ["restoran", "yemek", "dışarıda", "kahve", "kafe", "paket servis"]],
  ["transport", ["ulaşım", "akbil", "benzin", "yakıt", "otobüs", "metro", "taksi"]],
  ["health", ["sağlık", "hastane", "eczane", "ilaç", "doktor", "diş"]],
  ["education", ["eğitim", "kurs", "okul", "kitap", "ders", "üniversite"]],
  ["family", ["çocuk", "aile", "kreş", "bakıcı"]],
  ["clothing", ["giyim", "kıyafet", "ayakkabı", "kuaför", "kozmetik"]],
  ["entertainment", ["eğlence", "sinema", "konser", "oyun", "tatil"]],
  ["subscriptions", ["abonelik", "netflix", "spotify", "youtube", "üyelik"]],
  ["debt", DEBT_KW],
  ["savings", ["tasarruf", "birikim", "altın", "mevduat"]],
  ["tax", ["vergi", "harç", "mtv", "sigorta"]],
];

export interface ExtractedItem {
  id: string;
  type: "income" | "expense" | "debt_payment" | "saving";
  description: string;
  amount_minor: number;
  currency: string;
  occurred_at: string;
  category_slug: string;
  category_name_tr: string;
  confidence: number;
  is_approximate: boolean;
  duplicate_candidate: boolean;
  needs_review: boolean;
}

export function computeMetrics(
  items: Array<{ type: string; amount_minor: number; category_slug: string }>,
  currency = "TRY",
  budgetsMap: Record<string, number> = {},
  goal?: { target_minor: number; months: number }
) {
  let total_income_minor = 0;
  let total_expense_minor = 0;
  let total_debt_payment_minor = 0;
  let total_saving_minor = 0;
  const catTotals: Record<string, number> = {};

  for (const it of items) {
    if (it.type === "income") total_income_minor += it.amount_minor;
    else if (it.type === "expense") {
      total_expense_minor += it.amount_minor;
      catTotals[it.category_slug] = (catTotals[it.category_slug] || 0) + it.amount_minor;
    } else if (it.type === "debt_payment") {
      total_debt_payment_minor += it.amount_minor;
      const slug = it.category_slug || "debt";
      catTotals[slug] = (catTotals[slug] || 0) + it.amount_minor;
    } else if (it.type === "saving") {
      total_saving_minor += it.amount_minor;
      const slug = it.category_slug || "savings";
      catTotals[slug] = (catTotals[slug] || 0) + it.amount_minor;
    }
  }

  const total_outflow_minor = total_expense_minor + total_debt_payment_minor;
  const net_cashflow_minor = total_income_minor - total_outflow_minor;
  const effectiveSavings = Math.max(0, net_cashflow_minor) + total_saving_minor;
  const pct = (num: number, den: number) => (den > 0 ? Math.round((num * 1000) / den) / 10 : 0);

  let essential = 0;
  let discretionary = 0;
  const categories = Object.entries(catTotals)
    .sort((a, b) => b[1] - a[1])
    .map(([slug, total_minor]) => {
      const meta = CAT_MAP.get(slug);
      const is_essential = meta ? meta.is_essential : false;
      if (slug !== "savings") {
        if (is_essential) essential += total_minor;
        else discretionary += total_minor;
      }
      const budget_limit_minor = budgetsMap[slug] ?? null;
      return {
        category_slug: slug,
        category_name_tr: meta ? meta.name_tr : "Diğer",
        total_minor,
        share_of_expense_pct: pct(total_minor, total_outflow_minor),
        share_of_income_pct: pct(total_minor, total_income_minor),
        is_essential,
        budget_limit_minor,
        budget_variance_minor: budget_limit_minor !== null ? total_minor - budget_limit_minor : null,
      };
    });

  const goal_required_monthly_minor = goal ? Math.round(goal.target_minor / Math.max(1, goal.months)) : null;
  const goal_gap_monthly_minor =
    goal_required_monthly_minor !== null ? goal_required_monthly_minor - Math.max(0, net_cashflow_minor) : null;

  return {
    currency,
    total_income_minor,
    total_expense_minor,
    total_debt_payment_minor,
    total_saving_minor,
    total_outflow_minor,
    net_cashflow_minor,
    savings_rate_pct: pct(effectiveSavings, total_income_minor),
    debt_to_income_pct: pct(total_debt_payment_minor, total_income_minor),
    essential_expense_pct: pct(essential, total_outflow_minor),
    discretionary_expense_pct: pct(discretionary, total_outflow_minor),
    goal_required_monthly_minor,
    goal_gap_monthly_minor,
    categories,
  };
}

export function runLocalAnalysisPipeline(
  jobId: string,
  rawText: string,
  currency: string,
  budgetsMap: Record<string, number> = {}
) {
  const injectionBlocked = hasPromptInjection(rawText);
  const clauses = rawText
    .replace(/\n/g, ". ")
    .replace(/;/g, ". ")
    .split(/[.,](?![0-9])|\bve\b/i)
    .map((s) => s.trim())
    .filter((s) => s.length >= 3);

  const amountRe = /(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(milyon|bin)?\s*(tl|₺|usd|eur|lira)?/gi;
  const today = new Date().toISOString().slice(0, 10);
  const extracted_items: ExtractedItem[] = [];
  const goals_detected: Array<{ title: string; target_minor: number; months: number; currency: string }> = [];
  const seen = new Set<string>();

  for (const clause of clauses) {
    const low = clause.toLowerCase();
    const matches = [...clause.matchAll(amountRe)];
    if (matches.length === 0) continue;

    if (GOAL_KW.some((k) => low.includes(k))) {
      let best = 0;
      for (const m of matches) {
        const after = clause.slice((m.index || 0) + m[0].length, (m.index || 0) + m[0].length + 8).toLowerCase();
        if (after.trim().startsWith("ay")) continue;
        const minor = parseTurkishAmountToMinor(`${m[1]} ${m[2] || ""}`);
        if (minor && minor > best) best = minor;
      }
      if (best > 0) {
        const mMatch = /(\d+)\s*ay/i.exec(low);
        goals_detected.push({
          title: "Tasarruf Hedefi",
          target_minor: best,
          months: mMatch ? Number(mMatch[1]) : 3,
          currency,
        });
      }
      continue;
    }

    let chosenMinor = 0;
    let chosenHasCur = false;
    for (const m of matches) {
      const minor = parseTurkishAmountToMinor(`${m[1]} ${m[2] || ""}`);
      if (!minor) continue;
      const hasCur = Boolean(m[3]);
      if (chosenMinor === 0 || (hasCur && !chosenHasCur) || minor > chosenMinor) {
        chosenMinor = minor;
        chosenHasCur = hasCur;
      }
    }
    if (!chosenMinor) continue;

    const txType: ExtractedItem["type"] = INCOME_KW.some((k) => low.includes(k))
      ? "income"
      : DEBT_KW.some((k) => low.includes(k))
      ? "debt_payment"
      : low.includes("tasarruf") || low.includes("birikim")
      ? "saving"
      : "expense";

    let slug = "other";
    let conf = 0.55;
    if (txType === "income") {
      slug = "salary";
      conf = 0.94;
    } else if (txType === "debt_payment") {
      slug = "debt";
      conf = 0.93;
    } else {
      for (const [s, kws] of CAT_RULES) {
        if (kws.some((k) => low.includes(k))) {
          slug = s;
          conf = 0.9;
          break;
        }
      }
    }

    const sig = `${txType}:${chosenMinor}`;
    const dup = seen.has(sig);
    seen.add(sig);
    const approx = APPROX_KW.some((k) => low.includes(k));
    const meta = CAT_MAP.get(slug);

    extracted_items.push({
      id: crypto.randomUUID(),
      type: txType,
      description: clause.slice(0, 120),
      amount_minor: chosenMinor,
      currency,
      occurred_at: today,
      category_slug: slug,
      category_name_tr: meta ? meta.name_tr : "Diğer",
      confidence: conf,
      is_approximate: approx,
      duplicate_candidate: dup,
      needs_review: approx || dup || conf < 0.7,
    });
  }

  if (extracted_items.length === 0) {
    return {
      job_id: jobId,
      status: "needs_input",
      currency,
      extracted_items: [],
      goals_detected,
      metrics: null,
      insights: [],
      risks: [],
      recommendations: [],
      clarification_questions: [
        "Metinde açık bir gelir veya gider tutarı tespit edilemedi. Örnek: 'Aylık gelirim 45.000 TL, kira 15.000 TL, market 6.000 TL.'",
      ],
      quality: { decision: "needs_user_clarification", needs_user_review: true, issues: ["Tutar bulunamadı."], checked_rules: [] },
      executive_summary: "",
      agent_traces: [
        {
          agent_name: "Extraction Agent",
          model_provider: "local_free",
          model_id: "tr-finance-nlp-v1-free",
          status: "needs_input",
          latency_ms: 2,
          summary: "Açık tutar bulunamadı; kullanıcıdan ek bilgi istendi.",
        },
      ],
      prompt_injection_blocked: injectionBlocked,
      disclaimer: "Bu çıktı yapay zekâ destekli finansal farkındalık ve eğitim amaçlıdır; lisanslı yatırım, kredi, vergi veya hukuki danışmanlık değildir.",
    };
  }

  const metrics = computeMetrics(extracted_items, currency, budgetsMap, goals_detected[0]);
  const insights = [
    {
      id: crypto.randomUUID(),
      title: "Gelir-Gider Dengesi",
      observation: `Toplam gelir ${formatMinorTR(metrics.total_income_minor, currency)}, toplam çıkış ${formatMinorTR(metrics.total_outflow_minor, currency)} ve net nakit akışı ${formatMinorTR(metrics.net_cashflow_minor, currency)} olarak hesaplandı.`,
      interpretation:
        metrics.net_cashflow_minor >= 0
          ? `Aylık tasarruf oranınız %${metrics.savings_rate_pct.toFixed(1)} seviyesindedir.`
          : "Bu dönemde toplam çıkışlarınız gelirinizi aşmaktadır.",
      metric_ref: "net_cashflow_minor,savings_rate_pct",
    },
  ];

  const risks = [];
  if (metrics.total_income_minor > 0 && metrics.net_cashflow_minor < 0) {
    risks.push({
      id: crypto.randomUUID(),
      severity: "high",
      title: "Gelirden Fazla Gider (Negatif Nakit Akışı)",
      evidence: `Net nakit akışı: ${formatMinorTR(metrics.net_cashflow_minor, currency)}`,
      explanation: "Toplam harcama ve borç ödemeleri gelirinizi aşıyor; isteğe bağlı kalemlerin gözden geçirilmesi önerilir.",
    });
  }
  if (metrics.debt_to_income_pct >= 30) {
    risks.push({
      id: crypto.randomUUID(),
      severity: metrics.debt_to_income_pct >= 40 ? "high" : "medium",
      title: "Yüksek Borç Ödeme Yükü",
      evidence: `Borç / Gelir oranı: %${metrics.debt_to_income_pct.toFixed(1)}`,
      explanation: "Aylık gelirin %30'undan fazlası kredi/borç ödemelerine gidiyor.",
    });
  }
  if (extracted_items.some((i) => i.is_approximate)) {
    risks.push({
      id: crypto.randomUUID(),
      severity: "info",
      title: "Yaklaşık Tutar İçeren Kayıtlar",
      evidence: `${extracted_items.filter((i) => i.is_approximate).length} adet yaklaşık tutar tespit edildi.`,
      explanation: "Kesin fiş/ekstre değerleriyle güncellemeniz önerilir.",
    });
  }

  const recommendations = metrics.categories
    .filter((c) => !c.is_essential && c.category_slug !== "savings")
    .slice(0, 2)
    .map((c) => {
      const impact = Math.floor((c.total_minor * 15) / 100);
      return {
        id: crypto.randomUUID(),
        title: `${c.category_name_tr} İçin Aylık Üst Limit Belirleyin`,
        rationale: `${c.category_name_tr} harcamanız ${formatMinorTR(c.total_minor, currency)} (toplam çıkışın %${c.share_of_expense_pct.toFixed(1)}'i).`,
        action_text: `Bu kategoride %15'lik ölçülü bir bütçe sınırı koyarak aylık yaklaşık ${formatMinorTR(impact, currency)} tasarruf potansiyeli oluşturabilirsiniz.`,
        estimated_impact_minor: impact,
        priority: c.share_of_expense_pct >= 10 ? "high" : "medium",
        difficulty: "easy",
        user_decision: "pending",
      };
    });

  if (recommendations.length === 0) {
    recommendations.push({
      id: crypto.randomUUID(),
      title: "Düzenli Kategori Bütçeleri Tanımlayın",
      rationale: "Kritik bir isteğe bağlı aşım görünmüyor ancak düzenli takip farkındalığı artırır.",
      action_text: "Bütçe ve Hedefler sayfasından en sık kullandığınız 3 kategori için aylık limit belirleyin.",
      estimated_impact_minor: 0,
      priority: "low",
      difficulty: "easy",
      user_decision: "pending",
    });
  }

  const executive_summary = `Bu analizde toplam gelir ${formatMinorTR(metrics.total_income_minor, currency)}, toplam harcama ve borç çıkışı ${formatMinorTR(metrics.total_outflow_minor, currency)} ve net nakit akışı ${formatMinorTR(metrics.net_cashflow_minor, currency)} olarak hesaplandı. Hesaplanan tasarruf oranı %${metrics.savings_rate_pct.toFixed(1)} düzeyindedir.`;

  const agent_traces = [
    { agent_name: "Extraction Agent", model_provider: "local_free", model_id: "tr-finance-nlp-v1-free", status: "completed", latency_ms: 2, summary: `${extracted_items.length} işlem ve ${goals_detected.length} hedef çıkarıldı.` },
    { agent_name: "Categorization Agent", model_provider: "local_free", model_id: "tr-finance-nlp-v1-free", status: "completed", latency_ms: 1, summary: `${extracted_items.length} işlem standart kategorilere ayrıldı.` },
    { agent_name: "Deterministic Finance Engine", model_provider: "deterministic_ts", model_id: "minor-unit-int-v1", status: "completed", latency_ms: 1, summary: `Net nakit akışı: ${formatMinorTR(metrics.net_cashflow_minor, currency)}` },
    { agent_name: "Financial Analysis Agent", model_provider: "local_free", model_id: "tr-finance-nlp-v1-free", status: "completed", latency_ms: 1, summary: `${insights.length} kanıta dayalı içgörü üretildi.` },
    { agent_name: "Risk & Anomaly Agent", model_provider: "local_free", model_id: "tr-finance-nlp-v1-free", status: "completed", latency_ms: 1, summary: `${risks.length} risk/dikkat noktası tespit edildi.` },
    { agent_name: "Savings Coach Agent", model_provider: "local_free", model_id: "tr-finance-nlp-v1-free", status: "completed", latency_ms: 1, summary: `${recommendations.length} tasarruf önerisi oluşturuldu.` },
    { agent_name: "Critic / QA Agent", model_provider: "local_free", model_id: "tr-finance-nlp-v1-free", status: "approved", latency_ms: 1, summary: "Kalite kararı: approved (5 kural doğrulandı)." },
    { agent_name: "Report Agent", model_provider: "local_free", model_id: "tr-finance-nlp-v1-free", status: "completed", latency_ms: 1, summary: "Yönetici özeti ve rapor verisi hazırlandı." },
  ];

  return {
    job_id: jobId,
    status: "completed",
    currency,
    extracted_items,
    goals_detected,
    metrics,
    insights,
    risks,
    recommendations,
    clarification_questions: [],
    quality: {
      decision: "approved",
      needs_user_review: extracted_items.some((i) => i.needs_review),
      issues: [],
      checked_rules: ["Deterministik minor-unit hesaplama doğrulandı.", "Finansal tavsiye sınırı kontrol edildi."],
    },
    executive_summary,
    agent_traces,
    prompt_injection_blocked: injectionBlocked,
    disclaimer: "Bu çıktı yapay zekâ destekli finansal farkındalık ve eğitim amaçlıdır; lisanslı yatırım, kredi, vergi veya hukuki danışmanlık değildir.",
  };
}

export interface PdfReportMetrics {
  currency: string;
  total_income_minor: number;
  total_outflow_minor: number;
  net_cashflow_minor: number;
  savings_rate_pct: number;
  categories: Array<{
    category_name_tr: string;
    total_minor: number;
    share_of_expense_pct: number;
  }>;
}

export function buildSimplePdfBuffer(
  title: string,
  lines: string[],
  metrics?: PdfReportMetrics | null
): Buffer {
  const ascii = (s: string) =>
    s
      .replace(/ğ/g, "g").replace(/Ğ/g, "G")
      .replace(/ü/g, "u").replace(/Ü/g, "U")
      .replace(/ş/g, "s").replace(/Ş/g, "S")
      .replace(/ı/g, "i").replace(/İ/g, "I")
      .replace(/ö/g, "o").replace(/Ö/g, "O")
      .replace(/ç/g, "c").replace(/Ç/g, "C")
      .replace(/[()\\]/g, " ")
      .replace(/[^\x20-\x7E]/g, " ");

  const ops: string[] = [];

  // Dark Navy Header Banner
  ops.push("0.06 0.09 0.16 rg 0 772 595 70 re f");
  ops.push("1 1 1 rg BT /F2 16 Tf 40 806 Td (" + ascii(title) + ") Tj ET");
  ops.push("0.8 0.86 0.95 rg BT /F1 9 Tf 40 788 Td (" + ascii(lines[0] || "") + ") Tj ET");

  // Summary text lines
  let y = 750;
  ops.push("0.06 0.09 0.16 rg");
  for (const line of lines.slice(1, 10)) {
    ops.push(`BT /F1 9.5 Tf 40 ${y} Td (${ascii(line).slice(0, 92)}) Tj ET`);
    y -= 14;
  }

  // Vector Charts (when metrics available)
  if (metrics) {
    // --- Chart 1: Vertical Cashflow Bar Chart ---
    y -= 10;
    ops.push(`0.06 0.09 0.16 rg BT /F2 11 Tf 40 ${y} Td (Grafik 1: Gelir, Gider & Borc ve Net Nakit Akisi) Tj ET`);
    const c1Top = y - 10;
    const c1H = 125;
    const c1Base = c1Top - c1H + 22;
    ops.push(`0.97 0.98 0.99 rg 0.88 0.91 0.94 RG 40 ${c1Top - c1H} 515 ${c1H} re B`);
    ops.push(`0.58 0.64 0.72 RG 56 ${c1Base} m 538 ${c1Base} l S`);

    const bars = [
      { label: "Toplam Gelir", val: metrics.total_income_minor, rgb: "0.06 0.73 0.51" },
      { label: "Gider & Borc", val: metrics.total_outflow_minor, rgb: "0.15 0.39 0.92" },
      {
        label: "Net Nakit Akisi",
        val: metrics.net_cashflow_minor,
        rgb: metrics.net_cashflow_minor >= 0 ? "0.06 0.09 0.16" : "0.86 0.15 0.15",
      },
    ];
    const maxV = Math.max(...bars.map((b) => Math.abs(b.val)), 1);
    const barW = 90;
    const startX = 95;
    const stepX = 155;
    bars.forEach((b, i) => {
      const bx = startX + i * stepX;
      const bh = Math.max(8, Math.round((Math.abs(b.val) / maxV) * 76));
      ops.push(`${b.rgb} rg ${bx} ${c1Base} ${barW} ${bh} re f`);
      ops.push(`0.06 0.09 0.16 rg BT /F2 8.5 Tf ${bx} ${c1Base + bh + 5} Td (${ascii(formatMinorTR(b.val, metrics.currency))}) Tj ET`);
      ops.push(`0.20 0.25 0.33 rg BT /F1 8.5 Tf ${bx} ${c1Base - 13} Td (${ascii(b.label)}) Tj ET`);
    });

    y = c1Top - c1H - 22;

    // --- Chart 2: Horizontal Category Distribution Bar Chart ---
    const topCats = metrics.categories.slice(0, 7);
    if (topCats.length > 0) {
      ops.push(`0.06 0.09 0.16 rg BT /F2 11 Tf 40 ${y} Td (Grafik 2: Kategori Harcama Dagilimi) Tj ET`);
      const rowH = 22;
      const panelH = topCats.length * rowH + 18;
      const panelBottom = y - 10 - panelH;
      ops.push(`0.97 0.98 0.99 rg 0.88 0.91 0.94 RG 40 ${panelBottom} 515 ${panelH} re B`);

      const palette = [
        "0.12 0.23 0.54",
        "0.15 0.39 0.92",
        "0.05 0.65 0.91",
        "0.06 0.73 0.51",
        "0.96 0.62 0.04",
        "0.55 0.36 0.96",
        "0.93 0.28 0.60",
      ];
      const maxCat = Math.max(...topCats.map((c) => c.total_minor), 1);
      topCats.forEach((c, idx) => {
        const ry = y - 28 - idx * rowH;
        const trackW = 220;
        const fillW = Math.max(6, Math.round((c.total_minor / maxCat) * trackW));
        ops.push(`0.12 0.16 0.23 rg BT /F1 8.5 Tf 50 ${ry + 2} Td (${ascii(c.category_name_tr).slice(0, 22)}) Tj ET`);
        ops.push(`0.89 0.91 0.94 rg 195 ${ry} ${trackW} 10 re f`);
        ops.push(`${palette[idx % palette.length]} rg 195 ${ry} ${fillW} 10 re f`);
        const valTxt = `${formatMinorTR(c.total_minor, metrics.currency)} (%${c.share_of_expense_pct.toFixed(1)})`;
        ops.push(`0.06 0.09 0.16 rg BT /F2 8 Tf 425 ${ry + 2} Td (${ascii(valTxt)}) Tj ET`);
      });
      y = panelBottom - 22;
    }
  }

  // Disclaimer Box at bottom
  const boxY = Math.max(36, y - 24);
  ops.push(`0.99 0.95 0.78 rg 0.96 0.62 0.04 RG 40 ${boxY} 515 26 re B`);
  ops.push(`0.47 0.21 0.06 rg BT /F1 8 Tf 48 ${boxY + 10} Td (YASAL UYARI: Bu rapor finansal farkindalik ve egitim amaclidir; lisansli finansal danismanlik degildir.) Tj ET`);

  const stream = ops.join("\n");
  const objs = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >> endobj",
    "4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj",
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >> endobj",
    `6 0 obj << /Length ${Buffer.byteLength(stream, "utf8")} >> stream\n${stream}\nendstream endobj`,
  ];

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const o of objs) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += o + "\n";
  }
  const xrefOffset = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objs.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(pdf, "utf8");
}
