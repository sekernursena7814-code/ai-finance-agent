from __future__ import annotations

import sqlite3
from collections.abc import Generator
from pathlib import Path

from app.config import settings

DEFAULT_CATEGORIES = [
    ("salary", "Maaş / Gelir", "income", "#10B981", 1),
    ("housing", "Konut / Kira", "expense", "#1E3A8A", 1),
    ("utilities", "Faturalar", "expense", "#2563EB", 1),
    ("groceries", "Market / Gıda", "expense", "#0EA5E9", 1),
    ("dining", "Restoran / Dışarıda Yemek", "expense", "#F59E0B", 0),
    ("transport", "Ulaşım", "expense", "#6366F1", 1),
    ("health", "Sağlık", "expense", "#EF4444", 1),
    ("education", "Eğitim", "expense", "#8B5CF6", 1),
    ("family", "Çocuk / Aile", "expense", "#EC4899", 1),
    ("clothing", "Giyim / Kişisel Bakım", "expense", "#14B8A6", 0),
    ("entertainment", "Eğlence", "expense", "#F97316", 0),
    ("subscriptions", "Abonelikler", "expense", "#A855F7", 0),
    ("debt", "Borç / Kredi Ödemesi", "debt_payment", "#DC2626", 1),
    ("savings", "Tasarruf / Birikim", "saving", "#059669", 0),
    ("tax", "Vergi / Resmi Ödeme", "expense", "#475569", 1),
    ("other", "Diğer", "expense", "#64748B", 0),
]

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    full_name TEXT NOT NULL DEFAULT '',
    preferred_currency TEXT NOT NULL DEFAULT 'TRY',
    timezone TEXT NOT NULL DEFAULT 'Europe/Istanbul',
    ai_processing_consent INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS categories (
    slug TEXT PRIMARY KEY,
    name_tr TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('income', 'expense', 'debt_payment', 'saving')),
    color TEXT NOT NULL DEFAULT '#2563EB',
    is_essential INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS transactions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category_slug TEXT NOT NULL DEFAULT 'other' REFERENCES categories(slug),
    type TEXT NOT NULL CHECK (type IN ('income', 'expense', 'debt_payment', 'saving')),
    description TEXT NOT NULL,
    amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
    currency TEXT NOT NULL DEFAULT 'TRY',
    occurred_at TEXT NOT NULL,
    is_approximate INTEGER NOT NULL DEFAULT 0,
    source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'ai_extraction', 'csv_import')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_tx_user_date ON transactions(user_id, occurred_at DESC);

CREATE TABLE IF NOT EXISTS budgets (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category_slug TEXT NOT NULL REFERENCES categories(slug),
    period_month TEXT NOT NULL,
    limit_minor INTEGER NOT NULL CHECK (limit_minor > 0),
    currency TEXT NOT NULL DEFAULT 'TRY',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(user_id, category_slug, period_month)
);

CREATE TABLE IF NOT EXISTS savings_goals (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    target_minor INTEGER NOT NULL CHECK (target_minor > 0),
    current_minor INTEGER NOT NULL DEFAULT 0 CHECK (current_minor >= 0),
    currency TEXT NOT NULL DEFAULT 'TRY',
    target_date TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS analysis_jobs (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'needs_input', 'completed', 'failed', 'cancelled')),
    input_type TEXT NOT NULL DEFAULT 'free_text',
    period_start TEXT,
    period_end TEXT,
    currency TEXT NOT NULL DEFAULT 'TRY',
    raw_text_hash TEXT,
    clarification_payload TEXT,
    result_json TEXT,
    error_code TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    started_at TEXT,
    completed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_jobs_user ON analysis_jobs(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS agent_runs (
    id TEXT PRIMARY KEY,
    job_id TEXT NOT NULL REFERENCES analysis_jobs(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    agent_name TEXT NOT NULL,
    model_provider TEXT NOT NULL,
    model_id TEXT NOT NULL,
    status TEXT NOT NULL,
    latency_ms INTEGER NOT NULL DEFAULT 0,
    token_usage_json TEXT NOT NULL DEFAULT '{}',
    estimated_cost REAL NOT NULL DEFAULT 0.0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS recommendations (
    id TEXT PRIMARY KEY,
    job_id TEXT NOT NULL REFERENCES analysis_jobs(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    rationale TEXT NOT NULL,
    action_text TEXT NOT NULL,
    estimated_impact_minor INTEGER,
    priority TEXT NOT NULL CHECK (priority IN ('low', 'medium', 'high')),
    difficulty TEXT NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
    user_decision TEXT NOT NULL DEFAULT 'pending' CHECK (user_decision IN ('pending', 'accepted', 'rejected', 'deferred')),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS imports (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    filename TEXT NOT NULL,
    row_count INTEGER NOT NULL DEFAULT 0,
    imported_count INTEGER NOT NULL DEFAULT 0,
    skipped_duplicates INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS reports (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    job_id TEXT REFERENCES analysis_jobs(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    period_label TEXT NOT NULL,
    file_path TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS audit_events (
    id TEXT PRIMARY KEY,
    user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    event_type TEXT NOT NULL,
    metadata_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
"""


def get_connection(db_path: str | None = None) -> sqlite3.Connection:
    path = Path(db_path or settings.database_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA journal_mode = WAL;")
    return conn


def init_db(db_path: str | None = None) -> None:
    conn = get_connection(db_path)
    try:
        conn.executescript(SCHEMA_SQL)
        conn.executemany(
            "INSERT OR IGNORE INTO categories (slug, name_tr, kind, color, is_essential) VALUES (?, ?, ?, ?, ?)",
            DEFAULT_CATEGORIES,
        )
        conn.commit()
    finally:
        conn.close()


def get_db() -> Generator[sqlite3.Connection, None, None]:
    conn = get_connection()
    try:
        yield conn
    finally:
        conn.close()
