"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, Search, Trash2, Upload } from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { formatDateTR, formatMinorTR, parseTurkishToMinor } from "@/lib/formatters";

interface TxItem {
  id: string;
  category_slug: string;
  category_name_tr: string;
  type: "income" | "expense" | "debt_payment" | "saving";
  description: string;
  amount_minor: number;
  currency: string;
  occurred_at: string;
  source: string;
}

interface CategoryItem {
  slug: string;
  name_tr: string;
}

interface CsvPreview {
  filename: string;
  total_rows: number;
  valid_rows: Array<{
    description: string;
    amount_minor: number;
    type: string;
    category_slug: string;
    currency: string;
    occurred_at: string;
  }>;
  invalid_rows: Array<{ row: number; reason: string; raw: string }>;
}

export default function TransactionsPage() {
  const [items, setItems] = useState<TxItem[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState("");
  const [loading, setLoading] = useState(true);

  // Add form
  const [type, setType] = useState<"income" | "expense" | "debt_payment" | "saving">("expense");
  const [categorySlug, setCategorySlug] = useState("groceries");
  const [description, setDescription] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [occurredAt, setOccurredAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // CSV preview
  const [csvPreview, setCsvPreview] = useState<CsvPreview | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (filterType) qs.set("type", filterType);
      if (search.trim()) qs.set("search", search.trim());
      const [txs, cats] = await Promise.all([
        apiRequest<TxItem[]>(`/api/v1/transactions?${qs.toString()}`),
        apiRequest<CategoryItem[]>("/api/v1/categories"),
      ]);
      setItems(txs);
      setCategories(cats);
    } catch (err) {
      setError(err instanceof Error ? err.message : "İşlemler yüklenemedi.");
    } finally {
      setLoading(false);
    }
  }, [filterType, search]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    const minor = parseTurkishToMinor(amountInput);
    if (!minor) {
      setError("Lütfen geçerli bir pozitif tutar giriniz (Örn: 1.250,50).");
      return;
    }
    try {
      await apiRequest("/api/v1/transactions", {
        method: "POST",
        body: JSON.stringify({
          type,
          category_slug: categorySlug,
          description,
          amount_minor: minor,
          currency: "TRY",
          occurred_at: occurredAt,
        }),
      });
      setDescription("");
      setAmountInput("");
      setNotice("İşlem başarıyla eklendi.");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "İşlem eklenemedi.");
    }
  }

  async function handleDelete(id: string) {
    if (!window.confirm("Bu işlemi silmek istediğinize emin misiniz?")) return;
    await apiRequest(`/api/v1/transactions/${id}`, { method: "DELETE" });
    await loadData();
  }

  async function handleCsvUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError("");
    setNotice("");
    const fd = new FormData();
    fd.append("file", file);
    try {
      const prev = await apiRequest<CsvPreview>("/api/v1/transactions/csv/preview", {
        method: "POST",
        body: fd,
      });
      setCsvPreview(prev);
    } catch (err) {
      setError(err instanceof Error ? err.message : "CSV önizlenemedi.");
    }
  }

  async function confirmCsvImport() {
    if (!csvPreview) return;
    const res = await apiRequest<{ imported_count: number; skipped_duplicates: number }>(
      "/api/v1/transactions/csv/confirm",
      {
        method: "POST",
        body: JSON.stringify({ filename: csvPreview.filename, items: csvPreview.valid_rows }),
      }
    );
    setCsvPreview(null);
    setNotice(`${res.imported_count} işlem içe aktarıldı (${res.skipped_duplicates} mükerrer kayıt atlandı).`);
    await loadData();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">İşlemler ve CSV İçe Aktarma</h1>
          <p className="text-sm text-slate-500">Manuel gelir/gider ekleyin veya güvenli CSV önizleme ile toplu aktarın.</p>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
          <Upload className="h-4 w-4 text-blue-600" />
          CSV Yükle (Önizlemeli)
          <input type="file" accept=".csv,text/csv" onChange={handleCsvUpload} className="hidden" />
        </label>
      </div>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {notice && <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}

      {/* CSV Preview Panel */}
      {csvPreview && (
        <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-semibold text-slate-900">CSV Önizleme: {csvPreview.filename}</h2>
              <p className="text-xs text-slate-600">
                Geçerli: {csvPreview.valid_rows.length} satır • Hatalı/Engellenen: {csvPreview.invalid_rows.length} satır
              </p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setCsvPreview(null)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium"
              >
                İptal
              </button>
              <button
                onClick={confirmCsvImport}
                disabled={csvPreview.valid_rows.length === 0}
                className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                Onayla ve Kaydet
              </button>
            </div>
          </div>
          {csvPreview.invalid_rows.length > 0 && (
            <div className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
              <strong>Engellenen / Hatalı Satırlar:</strong>
              <ul className="mt-1 list-disc pl-4">
                {csvPreview.invalid_rows.slice(0, 5).map((r) => (
                  <li key={r.row}>Satır {r.row}: {r.reason}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Manual Add Form */}
      <form onSubmit={handleAdd} className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-2 lg:grid-cols-6">
        <select
          value={type}
          onChange={(e) => setType(e.target.value as typeof type)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="expense">Gider</option>
          <option value="income">Gelir</option>
          <option value="debt_payment">Borç / Kredi</option>
          <option value="saving">Tasarruf</option>
        </select>

        <select
          value={categorySlug}
          onChange={(e) => setCategorySlug(e.target.value)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          {categories.map((c) => (
            <option key={c.slug} value={c.slug}>{c.name_tr}</option>
          ))}
        </select>

        <input
          type="text"
          required
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Açıklama (Örn: Market)"
          className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
        />

        <input
          type="text"
          required
          value={amountInput}
          onChange={(e) => setAmountInput(e.target.value)}
          placeholder="Tutar (Örn: 1.250,50)"
          className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
        />

        <input
          type="date"
          required
          value={occurredAt}
          onChange={(e) => setOccurredAt(e.target.value)}
          className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
        />

        <button
          type="submit"
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" />
          Ekle
        </button>
      </form>

      {/* Filters + Table */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Açıklama ara..."
              className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-sm"
            />
          </div>
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">Tüm Türler</option>
            <option value="income">Gelir</option>
            <option value="expense">Gider</option>
            <option value="debt_payment">Borç / Kredi</option>
            <option value="saving">Tasarruf</option>
          </select>
        </div>

        {loading ? (
          <p className="py-8 text-center text-sm text-slate-500">Yükleniyor...</p>
        ) : items.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">Eşleşen işlem bulunamadı.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="py-2 pr-3">Tarih</th>
                  <th className="py-2 pr-3">Açıklama</th>
                  <th className="py-2 pr-3">Kategori</th>
                  <th className="py-2 pr-3">Kaynak</th>
                  <th className="py-2 pr-3 text-right">Tutar</th>
                  <th className="py-2 text-right">İşlem</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((tx) => (
                  <tr key={tx.id}>
                    <td className="py-2.5 pr-3 text-xs text-slate-500">{formatDateTR(tx.occurred_at)}</td>
                    <td className="py-2.5 pr-3 font-medium text-slate-800">{tx.description}</td>
                    <td className="py-2.5 pr-3">
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs">{tx.category_name_tr}</span>
                    </td>
                    <td className="py-2.5 pr-3 text-xs text-slate-500">{tx.source}</td>
                    <td
                      className={`py-2.5 pr-3 text-right font-semibold ${
                        tx.type === "income" ? "text-emerald-600" : "text-slate-900"
                      }`}
                    >
                      {tx.type === "income" ? "+" : "-"}
                      {formatMinorTR(tx.amount_minor, tx.currency)}
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        aria-label="İşlemi sil"
                        onClick={() => handleDelete(tx.id)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
