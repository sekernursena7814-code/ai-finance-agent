import { ShieldAlert } from "lucide-react";

export function DisclaimerBanner() {
  return (
    <div
      role="note"
      className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs text-amber-900"
    >
      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
      <p>
        <strong>Finansal Farkındalık ve Eğitim Uyarısı:</strong> AI Finance Agent bir karar destek ve bütçe
        farkındalık platformudur. Hiçbir banka hesabına bağlanmaz, ödeme/transfer yapmaz; lisanslı yatırım,
        kredi, vergi veya hukuki danışmanlık sunmaz.
      </p>
    </div>
  );
}
