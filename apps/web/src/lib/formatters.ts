export function formatMinorTR(amountMinor: number, currency = "TRY"): string {
  const sign = amountMinor < 0 ? "-" : "";
  const abs = Math.abs(Math.round(amountMinor));
  const major = Math.floor(abs / 100);
  const minor = abs % 100;
  const majorStr = major.toLocaleString("tr-TR");
  const symbol = currency === "TRY" ? "TL" : currency === "USD" ? "$" : currency === "EUR" ? "€" : currency;
  if (minor === 0) return `${sign}${majorStr} ${symbol}`;
  return `${sign}${majorStr},${String(minor).padStart(2, "0")} ${symbol}`;
}

export function parseTurkishToMinor(raw: string): number | null {
  let cleaned = raw.trim().replace(/\s+/g, "").replace(/tl|₺|\$|€/gi, "");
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
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num * 100);
}

export function formatDateTR(iso: string): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString("tr-TR", { day: "2-digit", month: "short", year: "numeric" });
}
