"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { FileDown, FileText, Trash2 } from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { formatDateTR } from "@/lib/formatters";

interface ReportItem {
  id: string;
  job_id: string | null;
  title: string;
  period_label: string;
  created_at: string;
}

export default function ReportsPage() {
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const list = await apiRequest<ReportItem[]>("/api/v1/reports");
      setReports(list);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">PDF Rapor Geçmişi</h1>
          <p className="text-sm text-slate-500">Yalnızca sizin hesabınıza ait, doğrulanmış Türkçe PDF raporlar.</p>
        </div>
        <Link
          href="/dashboard/assistant"
          className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
        >
          Yeni Analiz & Rapor
        </Link>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        {loading ? (
          <p className="py-8 text-center text-sm text-slate-500">Yükleniyor...</p>
        ) : reports.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">
            Henüz PDF rapor oluşturmadınız. AI Finans Asistanı sayfasından analiz çalıştırıp tek tıkla PDF üretebilirsiniz.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {reports.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                <div className="flex items-center gap-3">
                  <div className="rounded-xl bg-blue-50 p-2.5 text-blue-600">
                    <FileText className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{r.title}</p>
                    <p className="text-xs text-slate-500">
                      Dönem: {r.period_label} • Oluşturulma: {formatDateTR(r.created_at)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href={`/api/v1/reports/${r.id}/download`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    <FileDown className="h-3.5 w-3.5" />
                    İndir (PDF)
                  </a>
                  <button
                    onClick={async () => {
                      if (!window.confirm("Raporu kalıcı olarak silmek istiyor musunuz?")) return;
                      await apiRequest(`/api/v1/reports/${r.id}`, { method: "DELETE" });
                      await loadReports();
                    }}
                    className="rounded-xl border border-slate-200 p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
