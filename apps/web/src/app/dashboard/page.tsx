"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowDownRight,
  ArrowUpRight,
  Bot,
  PiggyBank,
  PlusCircle,
  TrendingUp,
  Wallet,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import { apiRequest } from "@/lib/api-client";
import { formatDateTR, formatMinorTR } from "@/lib/formatters";

interface DashboardSummary {
  currency: string;
  metrics: {
    total_income_minor: number;
    total_outflow_minor: number;
    net_cashflow_minor: number;
    savings_rate_pct: number;
    categories: Array<{
      category_slug: string;
      category_name_tr: string;
      total_minor: number;
      share_of_expense_pct: number;
    }>;
  };
  budget_total_minor: number;
  budget_used_minor: number;
  budget_utilization_pct: number;
  goal_target_minor: number;
  goal_current_minor: number;
  goal_progress_pct: number;
  monthly_series: Array<{ month: string; income_minor: number; expense_minor: number }>;
  recent_transactions: Array<{
    id: string;
    description: string;
    type: string;
    category_name_tr: string;
    amount_minor: number;
    currency: string;
    occurred_at: string;
  }>;
}

const CHART_COLORS = ["#1E3A8A", "#2563EB", "#0EA5E9", "#10B981", "#F59E0B", "#8B5CF6", "#EC4899"];

export default function DashboardHomePage() {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    apiRequest<DashboardSummary>("/api/v1/dashboard/summary")
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : "Panel verisi yüklenemedi."))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="py-12 text-center text-sm text-slate-500">Finansal verileriniz yükleniyor...</div>;
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        {error || "Veri yüklenemedi."}
      </div>
    );
  }

  const cur = data.currency;
  const barData = data.monthly_series.map((m) => ({
    month: m.month,
    Gelir: Math.round(m.income_minor / 100),
    Gider: Math.round(m.expense_minor / 100),
  }));
  const pieData = data.metrics.categories.slice(0, 7).map((c) => ({
    name: c.category_name_tr,
    value: Math.round(c.total_minor / 100),
    pct: c.share_of_expense_pct,
  }));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Finansal Genel Bakış</h1>
          <p className="text-sm text-slate-500">Tüm toplamlar deterministik Finance Engine ile hesaplanır.</p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link
            href="/dashboard/transactions"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <PlusCircle className="h-4 w-4" />
            İşlem Ekle
          </Link>
          <Link
            href="/dashboard/assistant"
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
          >
            <Bot className="h-4 w-4" />
            AI Analizi Başlat
          </Link>
        </div>
      </div>

      {/* 6 KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <KpiCard
          title="Toplam Gelir"
          value={formatMinorTR(data.metrics.total_income_minor, cur)}
          subtitle="Kayıtlı gelir toplamı"
          icon={<ArrowUpRight className="h-5 w-5 text-emerald-600" />}
          accent="emerald"
        />
        <KpiCard
          title="Toplam Gider & Borç"
          value={formatMinorTR(data.metrics.total_outflow_minor, cur)}
          subtitle="Harcama ve kredi çıkışları"
          icon={<ArrowDownRight className="h-5 w-5 text-rose-600" />}
          accent="rose"
        />
        <KpiCard
          title="Net Nakit Akışı"
          value={formatMinorTR(data.metrics.net_cashflow_minor, cur)}
          subtitle={data.metrics.net_cashflow_minor >= 0 ? "Pozitif nakit dengesi" : "Gelir aşımı var"}
          icon={<Wallet className="h-5 w-5 text-blue-600" />}
          accent="blue"
        />
        <KpiCard
          title="Tasarruf Oranı"
          value={`%${data.metrics.savings_rate_pct.toFixed(1)}`}
          subtitle="Net nakit / toplam gelir"
          icon={<TrendingUp className="h-5 w-5 text-indigo-600" />}
          accent="indigo"
        />
        <KpiCard
          title="Aylık Bütçe Kullanımı"
          value={`%${data.budget_utilization_pct.toFixed(1)}`}
          subtitle={
            data.budget_total_minor > 0
              ? `${formatMinorTR(data.budget_used_minor, cur)} / ${formatMinorTR(data.budget_total_minor, cur)}`
              : "Henüz bütçe tanımlanmadı"
          }
          icon={<Wallet className="h-5 w-5 text-amber-600" />}
          accent="amber"
        />
        <KpiCard
          title="Tasarruf Hedefi İlerlemesi"
          value={`%${data.goal_progress_pct.toFixed(1)}`}
          subtitle={
            data.goal_target_minor > 0
              ? `${formatMinorTR(data.goal_current_minor, cur)} / ${formatMinorTR(data.goal_target_minor, cur)}`
              : "Hedef eklemek için Bütçe & Hedefler'e gidin"
          }
          icon={<PiggyBank className="h-5 w-5 text-emerald-600" />}
          accent="emerald"
        />
      </div>

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">Gelir ve Gider Karşılaştırması</h2>
          <p className="mb-4 text-xs text-slate-500">Aylık bazda kayıtlı gelir ve giderleriniz</p>
          {barData.length === 0 ? (
            <EmptyChartState />
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={barData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="Gelir" fill="#10B981" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="Gider" fill="#2563EB" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">Kategori Dağılımı</h2>
          <p className="mb-4 text-xs text-slate-500">Harcamalarınızın kategorilere göre payı</p>
          {pieData.length === 0 ? (
            <EmptyChartState />
          ) : (
            <div className="grid items-center gap-4 sm:grid-cols-2">
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={pieData} dataKey="value" nameKey="name" innerRadius={48} outerRadius={80} paddingAngle={2}>
                      {pieData.map((entry, idx) => (
                        <Cell key={entry.name} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="space-y-2 text-xs">
                {pieData.map((c, idx) => (
                  <li key={c.name} className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 truncate text-slate-700">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                      />
                      <span className="truncate">{c.name}</span>
                    </span>
                    <span className="font-semibold text-slate-900">%{c.pct.toFixed(1)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      {/* Recent Transactions */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">Son İşlemler</h2>
          <Link href="/dashboard/transactions" className="text-xs font-semibold text-blue-600 hover:underline">
            Tümünü Gör
          </Link>
        </div>
        {data.recent_transactions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-500">
            Henüz kayıtlı işleminiz yok.{" "}
            <Link href="/dashboard/assistant" className="font-semibold text-blue-600 hover:underline">
              AI Finans Asistanı
            </Link>{" "}
            ile doğal dilde metin girerek hemen başlayabilirsiniz!
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="py-2 pr-4">Tarih</th>
                  <th className="py-2 pr-4">Açıklama</th>
                  <th className="py-2 pr-4">Kategori</th>
                  <th className="py-2 text-right">Tutar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.recent_transactions.map((tx) => (
                  <tr key={tx.id}>
                    <td className="py-2.5 pr-4 text-xs text-slate-500">{formatDateTR(tx.occurred_at)}</td>
                    <td className="py-2.5 pr-4 font-medium text-slate-800">{tx.description}</td>
                    <td className="py-2.5 pr-4">
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-700">
                        {tx.category_name_tr}
                      </span>
                    </td>
                    <td
                      className={`py-2.5 text-right font-semibold ${
                        tx.type === "income" ? "text-emerald-600" : "text-slate-900"
                      }`}
                    >
                      {tx.type === "income" ? "+" : "-"}
                      {formatMinorTR(tx.amount_minor, tx.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <DisclaimerBanner />
    </div>
  );
}

function KpiCard({
  title,
  value,
  subtitle,
  icon,
  accent,
}: {
  title: string;
  value: string;
  subtitle: string;
  icon: React.ReactNode;
  accent: string;
}) {
  const bg =
    accent === "emerald"
      ? "bg-emerald-50"
      : accent === "rose"
      ? "bg-rose-50"
      : accent === "amber"
      ? "bg-amber-50"
      : "bg-blue-50";
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium text-slate-500">{title}</p>
        <div className={`rounded-lg p-2 ${bg}`}>{icon}</div>
      </div>
      <p className="mt-2 text-2xl font-bold text-slate-900">{value}</p>
      <p className="mt-1 text-xs text-slate-500">{subtitle}</p>
    </div>
  );
}

function EmptyChartState() {
  return (
    <div className="flex h-56 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 text-center text-xs text-slate-500">
      Grafiklerin oluşması için işlem ekleyin veya AI Asistan ile bir metin analiz edip kaydedin.
    </div>
  );
}
