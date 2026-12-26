"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  FileDown,
  Save,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import { apiRequest } from "@/lib/api-client";
import { formatMinorTR } from "@/lib/formatters";

interface AnalysisResult {
  job_id: string;
  status: string;
  currency: string;
  extracted_items: Array<{
    id: string;
    type: string;
    description: string;
    amount_minor: number;
    currency: string;
    category_name_tr: string;
    confidence: number;
    is_approximate: boolean;
    duplicate_candidate: boolean;
    needs_review: boolean;
  }>;
  metrics: {
    currency: string;
    total_income_minor: number;
    total_outflow_minor: number;
    net_cashflow_minor: number;
    savings_rate_pct: number;
    debt_to_income_pct: number;
    categories: Array<{
      category_slug: string;
      category_name_tr: string;
      total_minor: number;
      share_of_expense_pct: number;
    }>;
  } | null;
  insights: Array<{ id: string; title: string; observation: string; interpretation: string }>;
  risks: Array<{ id: string; severity: string; title: string; evidence: string; explanation: string }>;
  recommendations: Array<{
    id: string;
    title: string;
    rationale: string;
    action_text: string;
    estimated_impact_minor: number | null;
    priority: string;
    difficulty: string;
    user_decision: string;
  }>;
  clarification_questions: string[];
  quality: { decision: string; needs_user_review: boolean; issues: string[]; checked_rules: string[] } | null;
  executive_summary: string;
  agent_traces: Array<{
    agent_name: string;
    model_provider: string;
    model_id: string;
    status: string;
    latency_ms: number;
    summary: string;
  }>;
  prompt_injection_blocked: boolean;
  disclaimer: string;
}

const SAMPLE_PROMPTS = [
  {
    label: "Standart Aylık Bütçe + Hedef",
    text: "Aylık net gelirim 52.000 TL. Kiraya 15.000 TL, markete 6.500 TL, ulaşıma 2.000 TL, dışarıda yemeğe 3.000 TL harcadım. Kredi taksidim 5.000 TL. İki aboneliğe toplam 450 TL ödüyorum. Önümüzdeki 3 ay içinde 20.000 TL biriktirmek istiyorum.",
  },
  {
    label: "Yüksek Borç & Dışarıda Yemek",
    text: "Maaşım 42.000 TL. Kredi kartı ve kredi taksitlerim toplam 18.500 TL. Kira 14.000 TL, dışarıda yemek 6.500 TL, market yaklaşık 5.500 TL, eğlence 2.500 TL.",
  },
  {
    label: "Öğrenci / Genç Profesyonel",
    text: "Burs ve freelance gelirim toplam 24.000 TL. Yurt 6.500 TL, market 4.200 TL, ulaşım 1.100 TL, kahve ve restoran 3.400 TL, internet ve abonelikler 650 TL. 6 ay içinde 18.000 TL biriktirmek istiyorum.",
  },
];

export default function AssistantPage() {
  const [text, setText] = useState(SAMPLE_PROMPTS[0].text);
  const [currency, setCurrency] = useState<"TRY" | "USD" | "EUR">("TRY");
  const [provider, setProvider] = useState("local_free");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [clarificationText, setClarificationText] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [savingTx, setSavingTx] = useState(false);
  const [creatingPdf, setCreatingPdf] = useState(false);

  async function runAnalysis(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    setLoading(true);
    try {
      const res = await apiRequest<AnalysisResult>("/api/v1/analysis", {
        method: "POST",
        body: JSON.stringify({
          text,
          currency,
          provider,
          save_extracted_transactions: false,
        }),
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Analiz sırasında hata oluştu.");
    } finally {
      setLoading(false);
    }
  }

  async function submitClarification() {
    if (!result || !clarificationText.trim()) return;
    setLoading(true);
    setError("");
    try {
      const res = await apiRequest<AnalysisResult>(`/api/v1/analysis/${result.job_id}/clarifications`, {
        method: "POST",
        body: JSON.stringify({ additional_text: clarificationText }),
      });
      setResult(res);
      setClarificationText("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Açıklama gönderilemedi.");
    } finally {
      setLoading(false);
    }
  }

  async function saveExtractedToAccount() {
    if (!result) return;
    setSavingTx(true);
    setNotice("");
    try {
      const res = await apiRequest<{ message: string }>(`/api/v1/analysis/${result.job_id}/save-transactions`, {
        method: "POST",
      });
      setNotice(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "İşlemler kaydedilemedi.");
    } finally {
      setSavingTx(false);
    }
  }

  async function decideRecommendation(recId: string, decision: "accepted" | "rejected" | "deferred") {
    if (!result) return;
    await apiRequest(`/api/v1/recommendations/${recId}`, {
      method: "PATCH",
      body: JSON.stringify({ decision }),
    });
    setResult({
      ...result,
      recommendations: result.recommendations.map((r) =>
        r.id === recId ? { ...r, user_decision: decision } : r
      ),
    });
  }

  async function createAndDownloadPdf() {
    if (!result) return;
    setCreatingPdf(true);
    setError("");
    try {
      const rep = await apiRequest<{ id: string; download_url: string }>("/api/v1/reports", {
        method: "POST",
        body: JSON.stringify({ job_id: result.job_id, title: "AI Finans Analiz Raporu" }),
      });
      window.open(rep.download_url, "_blank");
      setNotice("Türkçe PDF raporunuz oluşturuldu ve indiriliyor.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "PDF oluşturulamadı.");
    } finally {
      setCreatingPdf(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">AI Finans Asistanı</h1>
        <p className="text-sm text-slate-500">
          Gelir, gider, borç ve hedeflerinizi doğal dilde yazın; 8 uzman ajan adım adım analiz etsin.
        </p>
      </div>

      {/* Input Card */}
      <form onSubmit={runAnalysis} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap gap-2">
          <span className="text-xs font-medium text-slate-500 self-center mr-1">Hızlı Örnekler:</span>
          {SAMPLE_PROMPTS.map((s) => (
            <button
              type="button"
              key={s.label}
              onClick={() => setText(s.text)}
              className="rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100"
            >
              {s.label}
            </button>
          ))}
        </div>

        <textarea
          rows={4}
          required
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Örn: Aylık gelirim 48.000 TL, kira 14.500 TL, market yaklaşık 5.000 TL..."
          className="w-full rounded-xl border border-slate-300 p-3.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <select
              aria-label="Para birimi"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as "TRY" | "USD" | "EUR")}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="TRY">TRY (TL)</option>
              <option value="USD">USD ($)</option>
              <option value="EUR">EUR (€)</option>
            </select>
            <select
              aria-label="AI Motoru"
              value={provider}
              onChange={(e) => setProvider(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="local_free">%100 Ücretsiz Yerel Finans AI (Önerilen)</option>
              <option value="ollama">Yerel Ollama (Ücretsiz)</option>
              <option value="gemini">Google Gemini (API anahtarı varsa)</option>
              <option value="openai">OpenAI Responses API (API anahtarı varsa)</option>
              <option value="anthropic">Anthropic Claude (API anahtarı varsa)</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60"
          >
            <Sparkles className="h-4 w-4" />
            {loading ? "Ajanlar Analiz Ediyor..." : "Analizi Başlat"}
          </button>
        </div>

        <p className="text-[11px] text-slate-500">
          Gizlilik: Metninize TC Kimlik, IBAN veya kart numarası yazmayınız. İşlemler yalnızca siz onay verirseniz hesabınıza kaydedilir.
        </p>
      </form>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">{error}</div>}
      {notice && <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800">{notice}</div>}

      {/* Result View */}
      {result && (
        <div className="space-y-6">
          {result.prompt_injection_blocked && (
            <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900">
              <ShieldCheck className="h-4 w-4 shrink-0 text-amber-600" />
              Güvenlik Kalkanı: Metin içindeki sistem talimatı manipülasyon girişimi izole edildi ve yoksayıldı.
            </div>
          )}

          {/* Clarification Needed */}
          {result.status === "needs_input" && (
            <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5 space-y-3">
              <h2 className="font-semibold text-amber-900">Ek Bilgi Gerekiyor</h2>
              <ul className="list-disc pl-5 text-sm text-amber-800">
                {result.clarification_questions.map((q) => (
                  <li key={q}>{q}</li>
                ))}
              </ul>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={clarificationText}
                  onChange={(e) => setClarificationText(e.target.value)}
                  placeholder="Gelir ve gider tutarlarını ekleyin..."
                  className="flex-1 rounded-xl border border-amber-300 bg-white px-3 py-2 text-sm"
                />
                <button
                  onClick={submitClarification}
                  className="rounded-xl bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700"
                >
                  Gönder
                </button>
              </div>
            </div>
          )}

          {/* Executive Summary + Actions */}
          {result.metrics && (
            <>
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
                      <Bot className="h-3 w-3" /> AI Tarafından Oluşturuldu
                    </span>
                    <h2 className="mt-2 text-lg font-bold text-slate-900">Genel Değerlendirme</h2>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={saveExtractedToAccount}
                      disabled={savingTx}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                    >
                      <Save className="h-3.5 w-3.5" />
                      {savingTx ? "Kaydediliyor..." : "İşlemleri Hesabıma Kaydet"}
                    </button>
                    <button
                      onClick={createAndDownloadPdf}
                      disabled={creatingPdf}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                    >
                      <FileDown className="h-3.5 w-3.5" />
                      {creatingPdf ? "PDF Hazırlanıyor..." : "PDF Rapor İndir"}
                    </button>
                  </div>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-slate-700">{result.executive_summary}</p>

                <div className="mt-5 grid gap-3 sm:grid-cols-4">
                  <MiniStat label="Toplam Gelir" val={formatMinorTR(result.metrics.total_income_minor, result.currency)} />
                  <MiniStat label="Toplam Çıkış" val={formatMinorTR(result.metrics.total_outflow_minor, result.currency)} />
                  <MiniStat label="Net Nakit Akışı" val={formatMinorTR(result.metrics.net_cashflow_minor, result.currency)} />
                  <MiniStat label="Tasarruf Oranı" val={`%${result.metrics.savings_rate_pct.toFixed(1)}`} />
                </div>
              </div>

              {/* Extracted Items */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h3 className="mb-3 text-base font-semibold text-slate-900">
                  Ayıklanan ve Kategorize Edilen İşlemler ({result.extracted_items.length})
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 text-xs text-slate-500">
                      <tr>
                        <th className="py-2 pr-3">Açıklama</th>
                        <th className="py-2 pr-3">Kategori</th>
                        <th className="py-2 pr-3">Güven</th>
                        <th className="py-2 pr-3">Not</th>
                        <th className="py-2 text-right">Tutar</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {result.extracted_items.map((item) => (
                        <tr key={item.id}>
                          <td className="py-2 pr-3 font-medium text-slate-800">{item.description}</td>
                          <td className="py-2 pr-3">
                            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs">{item.category_name_tr}</span>
                          </td>
                          <td className="py-2 pr-3 text-xs text-slate-600">%{Math.round(item.confidence * 100)}</td>
                          <td className="py-2 pr-3 text-xs">
                            {item.is_approximate && <span className="mr-1 rounded bg-amber-100 px-1.5 py-0.5 text-amber-800">Yaklaşık</span>}
                            {item.duplicate_candidate && <span className="rounded bg-rose-100 px-1.5 py-0.5 text-rose-800">Tekrar Adayı</span>}
                            {!item.is_approximate && !item.duplicate_candidate && <span className="text-slate-400">Net</span>}
                          </td>
                          <td className="py-2 text-right font-semibold">
                            {formatMinorTR(item.amount_minor, item.currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Risks & Recommendations */}
              <div className="grid gap-6 lg:grid-cols-2">
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <h3 className="mb-3 flex items-center gap-2 text-base font-semibold text-slate-900">
                    <AlertTriangle className="h-4 w-4 text-amber-600" />
                    Risk ve Dikkat Noktaları
                  </h3>
                  {result.risks.length === 0 ? (
                    <p className="text-sm text-emerald-700">Kritik bir finansal risk tespit edilmedi.</p>
                  ) : (
                    <div className="space-y-3">
                      {result.risks.map((r) => (
                        <div key={r.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-semibold text-slate-900">{r.title}</p>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase ${
                                r.severity === "high"
                                  ? "bg-red-100 text-red-700"
                                  : r.severity === "medium"
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-blue-100 text-blue-700"
                              }`}
                            >
                              {r.severity}
                            </span>
                          </div>
                          <p className="mt-1 text-xs font-medium text-slate-700">Kanıt: {r.evidence}</p>
                          <p className="mt-1 text-xs text-slate-600">{r.explanation}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <h3 className="mb-3 flex items-center gap-2 text-base font-semibold text-slate-900">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    Tasarruf Koçu Önerileri
                  </h3>
                  <div className="space-y-3">
                    {result.recommendations.map((rec) => (
                      <div key={rec.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-slate-900">{rec.title}</p>
                          <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-semibold text-blue-800">
                            {rec.priority}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-600">{rec.rationale}</p>
                        <p className="mt-1.5 text-xs font-medium text-slate-800">{rec.action_text}</p>
                        <div className="mt-2.5 flex items-center gap-2">
                          {(["accepted", "deferred", "rejected"] as const).map((dec) => (
                            <button
                              key={dec}
                              type="button"
                              onClick={() => decideRecommendation(rec.id, dec)}
                              className={`rounded-lg px-2.5 py-1 text-[11px] font-medium ${
                                rec.user_decision === dec
                                  ? "bg-slate-900 text-white"
                                  : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                              }`}
                            >
                              {dec === "accepted" ? "Kabul Et" : dec === "deferred" ? "Ertele" : "Reddet"}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Agent Pipeline Trace */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h3 className="mb-3 text-sm font-semibold text-slate-900">
                  Çok Ajanlı İş Akışı İzleri (LangGraph Pipeline)
                </h3>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {result.agent_traces.map((t, idx) => (
                    <div key={`${t.agent_name}-${idx}`} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <p className="text-xs font-bold text-slate-900">{idx + 1}. {t.agent_name}</p>
                      <p className="mt-1 text-[11px] text-slate-600">{t.summary}</p>
                      <p className="mt-1.5 text-[10px] text-slate-400">
                        {t.model_provider} • {t.latency_ms} ms
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      <DisclaimerBanner />
    </div>
  );
}

function MiniStat({ label, val }: { label: string; val: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <p className="text-[11px] text-slate-500">{label}</p>
      <p className="mt-1 text-base font-bold text-slate-900">{val}</p>
    </div>
  );
}
