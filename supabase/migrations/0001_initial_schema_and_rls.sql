-- =============================================================================
-- AI Finance Agent — Supabase PostgreSQL Initial Schema & Strict RLS Policies
-- Free Tier Compatible | Minor-unit (BIGINT kuruş) monetary storage
-- =============================================================================

create extension if not exists "pgcrypto";

-- 1. Profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  preferred_currency char(3) not null default 'TRY',
  timezone text not null default 'Europe/Istanbul',
  ai_processing_consent boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Categories (global system categories have user_id IS NULL)
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  slug text not null,
  name_tr text not null,
  kind text not null check (kind in ('income', 'expense', 'debt_payment', 'saving')),
  color text not null default '#2563EB',
  is_essential boolean not null default false,
  created_at timestamptz not null default now(),
  unique (user_id, slug)
);

-- 3. Financial Accounts (manual buckets, no bank API)
create table if not exists public.financial_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  currency char(3) not null default 'TRY',
  created_at timestamptz not null default now()
);

-- 4. Transactions (monetary amounts strictly in BIGINT minor units, e.g. TRY kuruş)
create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id uuid references public.financial_accounts(id) on delete set null,
  category_id uuid references public.categories(id) on delete set null,
  category_slug text not null default 'other',
  type text not null check (type in ('income', 'expense', 'debt_payment', 'saving')),
  description text not null,
  amount_minor bigint not null check (amount_minor > 0),
  currency char(3) not null default 'TRY',
  occurred_at timestamptz not null default now(),
  is_approximate boolean not null default false,
  source text not null default 'manual' check (source in ('manual', 'ai_extraction', 'csv_import')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_transactions_user_date on public.transactions(user_id, occurred_at desc);

-- 5. Budgets
create table if not exists public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category_slug text not null,
  period_month char(7) not null, -- YYYY-MM
  limit_minor bigint not null check (limit_minor > 0),
  currency char(3) not null default 'TRY',
  created_at timestamptz not null default now(),
  unique (user_id, category_slug, period_month)
);

-- 6. Savings Goals
create table if not exists public.savings_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  target_minor bigint not null check (target_minor > 0),
  current_minor bigint not null default 0 check (current_minor >= 0),
  currency char(3) not null default 'TRY',
  target_date date,
  created_at timestamptz not null default now()
);

-- 7. Analysis Jobs & Results
create table if not exists public.analysis_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null check (status in ('queued', 'running', 'needs_input', 'completed', 'failed', 'cancelled')),
  input_type text not null default 'free_text' check (input_type in ('free_text', 'csv', 'manual')),
  period_start date,
  period_end date,
  currency char(3) not null default 'TRY',
  error_code text,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz
);

create table if not exists public.analysis_results (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null unique references public.analysis_jobs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  result_json jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists public.agent_runs (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.analysis_jobs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  agent_name text not null,
  model_provider text not null,
  model_id text not null,
  status text not null,
  latency_ms integer not null default 0,
  token_usage jsonb not null default '{}'::jsonb,
  estimated_cost numeric(12,6) default 0,
  created_at timestamptz not null default now()
);

-- 8. Recommendations, Imports, Reports, Consents, Audit
create table if not exists public.recommendations (
  id uuid primary key default gen_random_uuid(),
  job_id uuid references public.analysis_jobs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  rationale text not null,
  action_text text not null,
  priority text not null check (priority in ('low', 'medium', 'high')),
  difficulty text not null check (difficulty in ('easy', 'medium', 'hard')),
  user_decision text not null default 'pending' check (user_decision in ('pending', 'accepted', 'rejected', 'deferred')),
  created_at timestamptz not null default now()
);

create table if not exists public.imports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  filename text not null,
  row_count integer not null default 0,
  imported_count integer not null default 0,
  skipped_duplicates integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  job_id uuid references public.analysis_jobs(id) on delete set null,
  title text not null,
  period_label text not null,
  storage_path text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.user_consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  consent_type text not null,
  granted boolean not null,
  granted_at timestamptz not null default now()
);

create table if not exists public.audit_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  event_type text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- =============================================================================
-- ROW LEVEL SECURITY (RLS) — Mandatory on ALL user tables
-- =============================================================================
alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.financial_accounts enable row level security;
alter table public.transactions enable row level security;
alter table public.budgets enable row level security;
alter table public.savings_goals enable row level security;
alter table public.analysis_jobs enable row level security;
alter table public.analysis_results enable row level security;
alter table public.agent_runs enable row level security;
alter table public.recommendations enable row level security;
alter table public.imports enable row level security;
alter table public.reports enable row level security;
alter table public.user_consents enable row level security;
alter table public.audit_events enable row level security;

-- Profiles
create policy "profiles_own_all" on public.profiles
  for all to authenticated
  using (auth.uid() = id) with check (auth.uid() = id);

-- Categories (read global + own, write only own)
create policy "categories_read_global_or_own" on public.categories
  for select to authenticated
  using (user_id is null or auth.uid() = user_id);
create policy "categories_write_own" on public.categories
  for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Standard user_id ownership policies
create policy "accounts_own" on public.financial_accounts for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "transactions_own" on public.transactions for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "budgets_own" on public.budgets for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "goals_own" on public.savings_goals for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "jobs_own" on public.analysis_jobs for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "results_own" on public.analysis_results for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "agent_runs_own" on public.agent_runs for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "recommendations_own" on public.recommendations for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "imports_own" on public.imports for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "reports_own" on public.reports for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "consents_own" on public.user_consents for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "audit_read_own" on public.audit_events for select to authenticated using (auth.uid() = user_id);
