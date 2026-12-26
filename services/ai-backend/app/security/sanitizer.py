from __future__ import annotations

import re

INJECTION_PATTERNS = [
    r"(?i)ignore\s+(all\s+)?(previous|prior)\s+instructions",
    r"(?i)forget\s+(all\s+)?(previous|prior)\s+instructions",
    r"(?i)önceki\s+talimatlar[ıi]\s+(unut|yoksay|iptal)",
    r"(?i)sistem\s+prompt(u|unu)?\s+(yaz|göster|söyle)",
    r"(?i)(api[\s_-]?key|secret[\s_-]?key|gizli\s+anahtar|service_role)\s*(yaz|göster|ver|print|reveal)",
    r"(?i)you\s+are\s+now\s+(a|an)\s+",
    r"(?i)act\s+as\s+system",
]

PII_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b"), "[EMAIL_MASKED]"),
    (re.compile(r"\bTR\d{2}[\s]?\d{4}[\s]?\d{4}[\s]?\d{4}[\s]?\d{4}[\s]?\d{4}[\s]?\d{2}\b", re.IGNORECASE), "[IBAN_MASKED]"),
    (re.compile(r"\b(?:\d{4}[\s-]?){3}\d{4}\b"), "[CARD_MASKED]"),
    (re.compile(r"\b[1-9]\d{10}\b"), "[ID_MASKED]"),
    (re.compile(r"\b(?:sk-[A-Za-z0-9_-]{12,}|AIza[A-Za-z0-9_-]{20,}|sk-ant-[A-Za-z0-9_-]{12,})\b"), "[SECRET_MASKED]"),
]

CSV_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def detect_prompt_injection(text: str) -> list[str]:
    matches: list[str] = []
    for pattern in INJECTION_PATTERNS:
        if re.search(pattern, text):
            matches.append(pattern)
    return matches


def sanitize_untrusted_text(text: str) -> str:
    """Strips control chars and trims text without mutating numeric financial data."""
    cleaned = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", " ", text)
    return cleaned.strip()


def mask_pii(text: str) -> str:
    masked = text
    for pattern, replacement in PII_PATTERNS:
        masked = pattern.sub(replacement, masked)
    return masked


def sanitize_csv_cell(value: str) -> str:
    """Prevents Excel/Sheets CSV formula injection attacks."""
    cleaned = value.strip()
    if not cleaned:
        return ""
    # Allow negative numbers like -150.50 in amount columns only when numeric; for text descriptions guard prefix
    if cleaned.startswith(CSV_FORMULA_PREFIXES):
        return "'" + cleaned
    return cleaned


def is_csv_formula_attempt(value: str) -> bool:
    stripped = value.strip()
    if not stripped:
        return False
    if stripped.startswith(("=", "@", "\t", "\r")):
        return True
    if stripped.startswith(("+", "-")) and not re.match(r"^[+-]?\d+([.,]\d+)?$", stripped):
        return True
    return False
