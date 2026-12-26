"use client";

import { useCallback, useEffect, useState } from "react";
import { PiggyBank, Plus, Trash2 } from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { formatMinorTR, parseTurkishToMinor } from "@/lib/formatters";

interface BudgetItem {
  id: string;
  category_slug: string;
  category_name_tr: string;
  period_month: string;
  limit_minor: number;
  spent_minor: number;
  utilization_pct: number;
  currency: string;
}

interface GoalItem {
  id: string;
  title: string;
  target_minor: number;
  current_minor: number;
  remaining_minor: number;
  progress_pct: number;
  currency: string;
  target_date: string | null;
}

interface CategoryItem {
  slug: string;
  name_tr: string;
}

export default function BudgetsGoalsPage() {
  const [budgets, setBudgets] = useState<BudgetItem[]>([]);
  const [goals, setGoals] = useState<GoalItem[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [catSlug, setCatSlug] = useState("groceries");
  const [limitInput, setLimitInput] = useState("");
  const [goalTitle, setGoalTitle] = useState("");
  const [goalTarget, setGoalTarget] = useState("");
  const [goalCurrent, setGoalCurrent] = useState("0");
  const [error, setError] = useState("");

  const currentMonth = new Date().toISOString().slice(0, 7);

  const loadAll = useCallback(async () => {
    const [b, g, c] = await Promise.all([
      apiRequest<BudgetItem[]>(`/api/v1/budgets?period_month=${currentMonth}`),
      apiRequest<GoalItem[]>("/api/v1/goals"),
      apiRequest<CategoryItem[]>("/api/v1/categories"),
    ]);
    setBudgets(b);
    setGoals(g);
    setCategories(c);
  }, [currentMonth]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function addBudget(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const minor = parseTurkishToMinor(limitInput);
    if (!minor) {
      setError("Geçerli bir bütçe limiti girin.");
      return;
    }
    await apiRequest("/api/v1/budgets", {
      method: "POST",
      body: JSON.stringify({
        category_slug: catSlug,
        period_month: currentMonth,
        limit_minor: minor,
        currency: "TRY",
      }),
    });
    setLimitInput("");
    await loadAll();
  }

  async function addGoal(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const targetMinor = parseTurkishToMinor(goalTarget);
    const currentMinor = goalCurrent.trim() === "0" ? 0 : parseTurkishToMinor(goalCurrent) || 0;
    if (!targetMinor) {
      setError("Geçerli bir hedef tutarı girin.");
      return;
    }
    await apiRequest("/api/v1/goals", {
      method: "POST",
      body: JSON.stringify({
        title: goalTitle,
        target_minor: targetMinor,
        current_minor: currentMinor,
        currency: "TRY",
      }),
    });
    setGoalTitle("");
    setGoalTarget("");
    setGoalCurrent("0");
    await loadAll();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Bütçe ve Tasarruf Hedefleri</h1>
        <p className="text-sm text-slate-500">Kategori bazlı aylık limitler belirleyin ve birikim hedeflerinizi takip edin.</p>
      </div>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Budgets */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Aylık Kategori Bütçeleri ({currentMonth})</h2>
          <form onSubmit={addBudget} className="flex flex-wrap gap-2">
            <select
              value={catSlug}
              onChange={(e) => setCatSlug(e.target.value)}
              className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {categories.map((c) => (
                <option key={c.slug} value={c.slug}>{c.name_tr}</option>
              ))}
            </select>
            <input
              type="text"
              required
              value={limitInput}
              onChange={(e) => setLimitInput(e.target.value)}
              placeholder="Limit (Örn: 6.000)"
              className="w-36 rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <button className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-blue-700">
              <Plus className="h-4 w-4" /> Kaydet
            </button>
          </form>

          <div className="space-y-3">
            {budgets.length === 0 ? (
              <p className="text-xs text-slate-500">Bu ay için henüz bütçe eklenmedi.</p>
            ) : (
              budgets.map((b) => {
                const pct = Math.min(100, b.utilization_pct);
                const barColor = b.utilization_pct >= 100 ? "bg-red-500" : b.utilization_pct >= 80 ? "bg-amber-500" : "bg-emerald-500";
                return (
                  <div key={b.id} className="rounded-xl border border-slate-200 p-3.5">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-semibold text-slate-800">{b.category_name_tr}</span>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-slate-600">
                          {formatMinorTR(b.spent_minor, b.currency)} / {formatMinorTR(b.limit_minor, b.currency)} (%{b.utilization_pct.toFixed(0)})
                        </span>
                        <button
                          onClick={async () => {
                            await apiRequest(`/api/v1/budgets/${b.id}`, { method: "DELETE" });
                            await loadAll();
                          }}
                          className="text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div className={`h-full ${barColor}`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Savings Goals */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <PiggyBank className="h-4 w-4 text-emerald-600" />
            Tasarruf Hedefleri
          </h2>
          <form onSubmit={addGoal} className="grid gap-2 sm:grid-cols-3">
            <input
              type="text"
              required
              value={goalTitle}
              onChange={(e) => setGoalTitle(e.target.value)}
              placeholder="Hedef adı (Acil Fon)"
              className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              required
              value={goalTarget}
              onChange={(e) => setGoalTarget(e.target.value)}
              placeholder="Hedef (Örn: 20.000)"
              className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <button className="inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
              <Plus className="h-4 w-4" /> Hedef Ekle
            </button>
          </form>

          <div className="space-y-3">
            {goals.length === 0 ? (
              <p className="text-xs text-slate-500">Henüz tasarruf hedefi eklenmedi.</p>
            ) : (
              goals.map((g) => (
                <div key={g.id} className="rounded-xl border border-slate-200 p-3.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-semibold text-slate-800">{g.title}</span>
                    <button
                      onClick={async () => {
                        await apiRequest(`/api/v1/goals/${g.id}`, { method: "DELETE" });
                        await loadAll();
                      }}
                      className="text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    Biriken: {formatMinorTR(g.current_minor, g.currency)} / Hedef: {formatMinorTR(g.target_minor, g.currency)} • Kalan: {formatMinorTR(g.remaining_minor, g.currency)}
                  </p>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full bg-emerald-500" style={{ width: `${g.progress_pct}%` }} />
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
