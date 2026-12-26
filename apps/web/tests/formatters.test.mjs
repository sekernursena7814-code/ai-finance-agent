import test from "node:test";
import assert from "node:assert/strict";

// Mirror pure formatting & parsing checks for CI without heavy test runner overhead
function formatMinorTR(amountMinor, currency = "TRY") {
  const sign = amountMinor < 0 ? "-" : "";
  const abs = Math.abs(Math.round(amountMinor));
  const major = Math.floor(abs / 100);
  const minor = abs % 100;
  const majorStr = major.toLocaleString("tr-TR");
  const symbol = currency === "TRY" ? "TL" : currency === "USD" ? "$" : currency === "EUR" ? "€" : currency;
  if (minor === 0) return `${sign}${majorStr} ${symbol}`;
  return `${sign}${majorStr},${String(minor).padStart(2, "0")} ${symbol}`;
}

function parseTurkishToMinor(raw) {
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

test("formatMinorTR formats Turkish currency without float errors", () => {
  assert.equal(formatMinorTR(5200000, "TRY"), "52.000 TL");
  assert.equal(formatMinorTR(125050, "TRY"), "1.250,50 TL");
  assert.equal(formatMinorTR(-50000, "TRY"), "-500 TL");
});

test("parseTurkishToMinor parses Turkish currency strings safely", () => {
  assert.equal(parseTurkishToMinor("52.000 TL"), 5200000);
  assert.equal(parseTurkishToMinor("1.250,50 TL"), 125050);
  assert.equal(parseTurkishToMinor("-100"), null);
  assert.equal(parseTurkishToMinor(""), null);
});
