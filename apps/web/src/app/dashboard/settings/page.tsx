"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Download, Shield, Trash2 } from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";

export default function SettingsPage() {
  const { user, refreshUser, logout } = useAuth();
  const router = useRouter();
  const [fullName, setFullName] = useState(user?.full_name || "");
  const [currency, setCurrency] = useState<"TRY" | "USD" | "EUR">(user?.preferred_currency || "TRY");
  const [consent, setConsent] = useState(user?.ai_processing_consent ?? true);
  const [notice, setNotice] = useState("");

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setNotice("");
    await apiRequest("/api/v1/auth/me", {
      method: "PATCH",
      body: JSON.stringify({
        full_name: fullName,
        preferred_currency: currency,
        ai_processing_consent: consent,
      }),
    });
    await refreshUser();
    setNotice("Profil ve gizlilik tercihleriniz güncellendi.");
  }

  async function exportMyData() {
    const data = await apiRequest<Record<string, unknown>>("/api/v1/auth/me/export");
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "ai-finance-verilerim.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  async function deleteAccount() {
    if (!window.confirm("Hesabınız, tüm işlemleriniz ve PDF raporlarınız kalıcı olarak silinecek. Onaylıyor musunuz?")) {
      return;
    }
    await apiRequest("/api/v1/auth/me", { method: "DELETE" });
    await logout();
    router.push("/");
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Ayarlar, Gizlilik ve KVKK</h1>
        <p className="text-sm text-slate-500">Profil bilgilerinizi, yapay zekâ veri işleme rızanızı ve veri haklarınızı yönetin.</p>
      </div>

      {notice && <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}

      <form onSubmit={saveProfile} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4 max-w-xl">
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Ad Soyad</label>
          <input
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
          />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Varsayılan Para Birimi</label>
          <select
            value={currency}
            onChange={(e) => setCurrency(e.target.value as "TRY" | "USD" | "EUR")}
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm"
          >
            <option value="TRY">TRY (TL)</option>
            <option value="USD">USD ($)</option>
            <option value="EUR">EUR (€)</option>
          </select>
        </div>
        <label className="flex items-start gap-2.5 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
            className="mt-1 rounded border-slate-300"
          />
          <span>Yapay zekâ destekli kişisel finans analizi için veri işleme rızam aktiftir.</span>
        </label>
        <button className="rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700">
          Değişiklikleri Kaydet
        </button>
      </form>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm max-w-xl space-y-4">
        <div className="flex items-center gap-2 font-semibold text-slate-900">
          <Shield className="h-5 w-5 text-blue-600" />
          KVKK Veri Hakları
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            onClick={exportMyData}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-4 w-4" />
            Tüm Verilerimi Dışa Aktar (JSON)
          </button>
          <button
            onClick={deleteAccount}
            className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
          >
            <Trash2 className="h-4 w-4" />
            Hesabımı ve Verilerimi Kalıcı Sil
          </button>
        </div>
      </div>
    </div>
  );
}
