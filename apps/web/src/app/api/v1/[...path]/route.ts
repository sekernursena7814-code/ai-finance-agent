import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { NextRequest, NextResponse } from "next/server";
import {
  attachSessionCookie,
  attachVaultCookie,
  AUTH_VAULT_COOKIE,
  COOKIE_NAME,
  DATA_VAULT_COOKIE,
  decryptVaultCookie,
  encryptVaultCookie,
  getSessionFromRequest,
  hashPassword,
  isCsvFormulaAttempt,
  sanitizeCsvCell,
  signSession,
  verifyPassword,
} from "@/lib/server/auth";
import {
  buildSimplePdfBuffer,
  CAT_MAP,
  computeMetrics,
  DEFAULT_CATEGORIES,
  formatMinorTR,
  parseTurkishAmountToMinor,
  runLocalAnalysisPipeline,
} from "@/lib/server/finance-engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface StoredUser {
  id: string;
  email: string;
  password_hash: string;
  full_name: string;
  preferred_currency: "TRY" | "USD" | "EUR";
  timezone: string;
  ai_processing_consent: boolean;
  created_at: string;
}

interface StoredTx {
  id: string;
  user_id: string;
  category_slug: string;
  type: "income" | "expense" | "debt_payment" | "saving";
  description: string;
  amount_minor: number;
  currency: string;
  occurred_at: string;
  is_approximate: boolean;
  source: string;
  created_at: string;
}

interface StoredBudget {
  id: string;
  user_id: string;
  category_slug: string;
  period_month: string;
  limit_minor: number;
  currency: string;
}

interface StoredGoal {
  id: string;
  user_id: string;
  title: string;
  target_minor: number;
  current_minor: number;
  currency: string;
  target_date: string | null;
}

interface StoredJob {
  id: string;
  user_id: string;
  status: string;
  currency: string;
  result: ReturnType<typeof runLocalAnalysisPipeline>;
  created_at: string;
}

interface StoredReport {
  id: string;
  user_id: string;
  job_id: string | null;
  title: string;
  period_label: string;
  created_at: string;
}

interface Store {
  users: StoredUser[];
  transactions: StoredTx[];
  budgets: StoredBudget[];
  goals: StoredGoal[];
  jobs: StoredJob[];
  reports: StoredReport[];
}

interface DataVault {
  transactions: StoredTx[];
  budgets: StoredBudget[];
  goals: StoredGoal[];
  reports: StoredReport[];
}

const STORE_FILE = path.join(os.tmpdir(), "aifa-vercel-store.json");

function readTmpStore(): Store {
  try {
    if (fs.existsSync(STORE_FILE)) {
      return JSON.parse(fs.readFileSync(STORE_FILE, "utf8")) as Store;
    }
  } catch {
    // ignore corrupted temp store
  }
  return { users: [], transactions: [], budgets: [], goals: [], jobs: [], reports: [] };
}

function writeTmpStore(store: Store): void {
  try {
    fs.writeFileSync(STORE_FILE, JSON.stringify(store), "utf8");
  } catch {
    // ignore tmp write errors
  }
}

/**
 * Hydrates the store by merging persistent AES-256-GCM HttpOnly vault cookies
 * with warm serverless /tmp cache so accounts & data survive every Vercel cold start.
 */
function hydrateStoreFromRequest(req: NextRequest): Store {
  const store = readTmpStore();

  const vaultUsers = decryptVaultCookie<StoredUser[]>(req.cookies.get(AUTH_VAULT_COOKIE)?.value) || [];
  for (const vu of vaultUsers) {
    if (!store.users.some((u) => u.id === vu.id || u.email === vu.email)) {
      store.users.push(vu);
    }
  }

  const vaultData = decryptVaultCookie<DataVault>(req.cookies.get(DATA_VAULT_COOKIE)?.value);
  if (vaultData) {
    for (const tx of vaultData.transactions || []) {
      if (!store.transactions.some((t) => t.id === tx.id)) store.transactions.push(tx);
    }
    for (const b of vaultData.budgets || []) {
      if (!store.budgets.some((x) => x.id === b.id)) store.budgets.push(b);
    }
    for (const g of vaultData.goals || []) {
      if (!store.goals.some((x) => x.id === g.id)) store.goals.push(g);
    }
    for (const r of vaultData.reports || []) {
      if (!store.reports.some((x) => x.id === r.id)) store.reports.push(r);
    }
  }
  return store;
}

function syncAuthVault(res: NextResponse, users: StoredUser[], req: NextRequest): void {
  const existing = decryptVaultCookie<StoredUser[]>(req.cookies.get(AUTH_VAULT_COOKIE)?.value) || [];
  const merged = [...existing];
  for (const u of users) {
    const idx = merged.findIndex((m) => m.id === u.id || m.email === u.email);
    if (idx >= 0) merged[idx] = u;
    else merged.push(u);
  }
  attachVaultCookie(res, AUTH_VAULT_COOKIE, encryptVaultCookie(merged.slice(-5)));
}

function syncDataVault(res: NextResponse, store: Store, uid: string): void {
  const payload: DataVault = {
    transactions: store.transactions.filter((t) => t.user_id === uid).slice(0, 40),
    budgets: store.budgets.filter((b) => b.user_id === uid).slice(0, 20),
    goals: store.goals.filter((g) => g.user_id === uid).slice(0, 15),
    reports: store.reports.filter((r) => r.user_id === uid).slice(0, 15),
  };
  attachVaultCookie(res, DATA_VAULT_COOKIE, encryptVaultCookie(payload));
}

function errRes(status: number, message: string, code = `HTTP_${status}`) {
  return NextResponse.json(
    { error: { code, message, request_id: crypto.randomUUID(), details: [] } },
    { status }
  );
}

async function handle(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path: segments } = await context.params;
  const route = "/" + (segments || []).join("/");
  const method = req.method.toUpperCase();

  // Health
  if (method === "GET" && route === "/health") {
    return NextResponse.json({
      status: "ok",
      service: "ai-finance-agent-vercel-api",
      version: "1.1.0",
      llm_provider: "local_free",
      persistence: "encrypted-httponly-vault",
      cost_mode: "100% Free Educational Mode (Vercel Serverless)",
    });
  }

  // Categories
  if (method === "GET" && route === "/categories") {
    return NextResponse.json(DEFAULT_CATEGORIES);
  }

  const store = hydrateStoreFromRequest(req);

  // Auth: Register
  if (method === "POST" && route === "/auth/register") {
    const body = await req.json().catch(() => null);
    const email = String(body?.email || "").trim().toLowerCase();
    const password = String(body?.password || "");
    const full_name = String(body?.full_name || "").trim();
    const preferred_currency = (
      ["TRY", "USD", "EUR"].includes(body?.preferred_currency) ? body.preferred_currency : "TRY"
    ) as "TRY" | "USD" | "EUR";
    const ai_processing_consent = Boolean(body?.ai_processing_consent ?? true);

    if (!email || !email.includes("@") || password.length < 8) {
      return errRes(422, "Geçerli bir e-posta adresi ve en az 8 karakterli şifre giriniz.");
    }
    if (store.users.some((u) => u.email === email)) {
      return errRes(409, "Bu e-posta adresi ile kayıtlı bir hesap zaten mevcut.");
    }

    const user: StoredUser = {
      id: crypto.randomUUID(),
      email,
      password_hash: hashPassword(password),
      full_name,
      preferred_currency,
      timezone: "Europe/Istanbul",
      ai_processing_consent,
      created_at: new Date().toISOString(),
    };
    store.users.push(user);
    writeTmpStore(store);

    const publicUser = {
      id: user.id,
      email: user.email,
      full_name: user.full_name,
      preferred_currency: user.preferred_currency,
      timezone: user.timezone,
      ai_processing_consent: user.ai_processing_consent,
      created_at: user.created_at,
    };
    const token = signSession({ sub: user.id, ...publicUser });
    const res = NextResponse.json({ user: publicUser, access_token: token, token_type: "bearer" }, { status: 201 });
    attachSessionCookie(res, token);
    syncAuthVault(res, [user], req);
    return res;
  }

  // Auth: Login
  if (method === "POST" && route === "/auth/login") {
    const body = await req.json().catch(() => null);
    const email = String(body?.email || "").trim().toLowerCase();
    const password = String(body?.password || "");
    const user = store.users.find((u) => u.email === email);
    if (!user || !verifyPassword(password, user.password_hash)) {
      return errRes(401, "E-posta veya şifre hatalı.");
    }
    const publicUser = {
      id: user.id,
      email: user.email,
      full_name: user.full_name,
      preferred_currency: user.preferred_currency,
      timezone: user.timezone,
      ai_processing_consent: user.ai_processing_consent,
      created_at: user.created_at,
    };
    const token = signSession({ sub: user.id, ...publicUser });
    const res = NextResponse.json({ user: publicUser, access_token: token, token_type: "bearer" });
    attachSessionCookie(res, token);
    syncAuthVault(res, [user], req);
    return res;
  }

  // Auth: Logout (clears only active session cookie; keeps encrypted account/data vault intact!)
  if (method === "POST" && route === "/auth/logout") {
    const res = NextResponse.json({ message: "Oturum güvenli şekilde kapatıldı." });
    res.cookies.delete(COOKIE_NAME);
    return res;
  }

  // All routes below require authenticated session
  const session = getSessionFromRequest(req);
  if (!session) {
    return errRes(401, "Bu işlem için giriş yapmanız gerekmektedir.");
  }
  const uid = session.sub;

  // Auth: Me
  if (method === "GET" && route === "/auth/me") {
    const stored = store.users.find((u) => u.id === uid);
    return NextResponse.json({
      id: uid,
      email: stored?.email ?? session.email,
      full_name: stored?.full_name ?? session.full_name,
      preferred_currency: stored?.preferred_currency ?? session.preferred_currency,
      timezone: stored?.timezone ?? session.timezone,
      ai_processing_consent: stored?.ai_processing_consent ?? session.ai_processing_consent,
      created_at: stored?.created_at ?? session.created_at,
    });
  }

  if (method === "PATCH" && route === "/auth/me") {
    const body = await req.json().catch(() => ({}));
    const stored = store.users.find((u) => u.id === uid);
    const updated = {
      id: uid,
      email: stored?.email ?? session.email,
      full_name: typeof body.full_name === "string" ? body.full_name.trim() : stored?.full_name ?? session.full_name,
      preferred_currency: (
        ["TRY", "USD", "EUR"].includes(body.preferred_currency)
          ? body.preferred_currency
          : stored?.preferred_currency ?? session.preferred_currency
      ) as "TRY" | "USD" | "EUR",
      timezone: typeof body.timezone === "string" ? body.timezone : stored?.timezone ?? session.timezone,
      ai_processing_consent:
        typeof body.ai_processing_consent === "boolean"
          ? body.ai_processing_consent
          : stored?.ai_processing_consent ?? session.ai_processing_consent,
      created_at: stored?.created_at ?? session.created_at,
    };
    if (stored) {
      Object.assign(stored, updated);
      writeTmpStore(store);
    }
    const token = signSession({ sub: uid, ...updated });
    const res = NextResponse.json(updated);
    attachSessionCookie(res, token);
    if (stored) syncAuthVault(res, [stored], req);
    return res;
  }

  if (method === "GET" && route === "/auth/me/export") {
    return NextResponse.json({
      profile: { id: uid, email: session.email, full_name: session.full_name },
      transactions: store.transactions.filter((t) => t.user_id === uid),
      budgets: store.budgets.filter((b) => b.user_id === uid),
      savings_goals: store.goals.filter((g) => g.user_id === uid),
      analysis_jobs: store.jobs
        .filter((j) => j.user_id === uid)
        .map((j) => ({ id: j.id, status: j.status, created_at: j.created_at })),
    });
  }

  if (method === "DELETE" && route === "/auth/me") {
    store.users = store.users.filter((u) => u.id !== uid);
    store.transactions = store.transactions.filter((t) => t.user_id !== uid);
    store.budgets = store.budgets.filter((b) => b.user_id !== uid);
    store.goals = store.goals.filter((g) => g.user_id !== uid);
    store.jobs = store.jobs.filter((j) => j.user_id !== uid);
    store.reports = store.reports.filter((r) => r.user_id !== uid);
    writeTmpStore(store);
    const res = NextResponse.json({ message: "Hesabınız ve tüm finansal verileriniz kalıcı olarak silindi." });
    res.cookies.delete(COOKIE_NAME);
    const remainingUsers = (decryptVaultCookie<StoredUser[]>(req.cookies.get(AUTH_VAULT_COOKIE)?.value) || []).filter(
      (u) => u.id !== uid
    );
    if (remainingUsers.length > 0) {
      attachVaultCookie(res, AUTH_VAULT_COOKIE, encryptVaultCookie(remainingUsers));
    } else {
      res.cookies.delete(AUTH_VAULT_COOKIE);
    }
    res.cookies.delete(DATA_VAULT_COOKIE);
    return res;
  }

  // Dashboard summary
  if (method === "GET" && route === "/dashboard/summary") {
    const userTxs = store.transactions.filter((t) => t.user_id === uid);
    const month = new Date().toISOString().slice(0, 7);
    const userBudgets = store.budgets.filter((b) => b.user_id === uid && b.period_month === month);
    const budgetsMap: Record<string, number> = {};
    for (const b of userBudgets) budgetsMap[b.category_slug] = b.limit_minor;

    const metrics = computeMetrics(userTxs, session.preferred_currency, budgetsMap);
    const budget_total_minor = userBudgets.reduce((acc, b) => acc + b.limit_minor, 0);
    const budget_used_minor = metrics.categories
      .filter((c) => budgetsMap[c.category_slug] !== undefined)
      .reduce((acc, c) => acc + c.total_minor, 0);

    const userGoals = store.goals.filter((g) => g.user_id === uid);
    const goal_target_minor = userGoals.reduce((a, g) => a + g.target_minor, 0);
    const goal_current_minor = userGoals.reduce((a, g) => a + g.current_minor, 0);

    const monthlyMap: Record<string, { income_minor: number; expense_minor: number }> = {};
    for (const t of userTxs) {
      const m = t.occurred_at.slice(0, 7);
      if (!monthlyMap[m]) monthlyMap[m] = { income_minor: 0, expense_minor: 0 };
      if (t.type === "income") monthlyMap[m].income_minor += t.amount_minor;
      else if (t.type === "expense" || t.type === "debt_payment") monthlyMap[m].expense_minor += t.amount_minor;
    }

    return NextResponse.json({
      currency: session.preferred_currency,
      metrics,
      budget_total_minor,
      budget_used_minor,
      budget_utilization_pct: budget_total_minor > 0 ? Math.round((budget_used_minor * 1000) / budget_total_minor) / 10 : 0,
      goal_target_minor,
      goal_current_minor,
      goal_progress_pct: goal_target_minor > 0 ? Math.min(100, Math.round((goal_current_minor * 1000) / goal_target_minor) / 10) : 0,
      monthly_series: Object.entries(monthlyMap)
        .sort((a, b) => a[0].localeCompare(b[0]))
        .slice(-6)
        .map(([month, v]) => ({ month, ...v })),
      recent_transactions: userTxs.slice(0, 8).map((t) => ({
        ...t,
        category_name_tr: CAT_MAP.get(t.category_slug)?.name_tr || "Diğer",
      })),
      latest_analysis_id: store.jobs.find((j) => j.user_id === uid)?.id || null,
    });
  }

  // Transactions CRUD
  if (method === "GET" && route === "/transactions") {
    const typeFilter = req.nextUrl.searchParams.get("type") || "";
    const search = (req.nextUrl.searchParams.get("search") || "").trim().toLowerCase();
    const list = store.transactions
      .filter((t) => t.user_id === uid)
      .filter((t) => !typeFilter || t.type === typeFilter)
      .filter((t) => !search || t.description.toLowerCase().includes(search))
      .map((t) => ({ ...t, category_name_tr: CAT_MAP.get(t.category_slug)?.name_tr || "Diğer" }));
    return NextResponse.json(list);
  }

  if (method === "POST" && route === "/transactions") {
    const body = await req.json().catch(() => null);
    if (!body || !body.description || !Number.isInteger(body.amount_minor) || body.amount_minor <= 0) {
      return errRes(422, "Geçerli açıklama ve pozitif tutar giriniz.");
    }
    const tx: StoredTx = {
      id: crypto.randomUUID(),
      user_id: uid,
      category_slug: CAT_MAP.has(body.category_slug) ? body.category_slug : "other",
      type: ["income", "expense", "debt_payment", "saving"].includes(body.type) ? body.type : "expense",
      description: sanitizeCsvCell(String(body.description)).slice(0, 240),
      amount_minor: body.amount_minor,
      currency: ["TRY", "USD", "EUR"].includes(body.currency) ? body.currency : "TRY",
      occurred_at: String(body.occurred_at || new Date().toISOString().slice(0, 10)).slice(0, 10),
      is_approximate: Boolean(body.is_approximate),
      source: body.source || "manual",
      created_at: new Date().toISOString(),
    };
    store.transactions.unshift(tx);
    writeTmpStore(store);
    const res = NextResponse.json(
      { ...tx, category_name_tr: CAT_MAP.get(tx.category_slug)?.name_tr || "Diğer" },
      { status: 201 }
    );
    syncDataVault(res, store, uid);
    return res;
  }

  if (method === "DELETE" && route.startsWith("/transactions/")) {
    const id = segments[1];
    const before = store.transactions.length;
    store.transactions = store.transactions.filter((t) => !(t.id === id && t.user_id === uid));
    if (store.transactions.length === before) return errRes(404, "İşlem bulunamadı.");
    writeTmpStore(store);
    const res = NextResponse.json({ message: "İşlem silindi." });
    syncDataVault(res, store, uid);
    return res;
  }

  // CSV Preview & Confirm
  if (method === "POST" && route === "/transactions/csv/preview") {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return errRes(400, "CSV dosyası bulunamadı.");
    if (file.size > 2 * 1024 * 1024) return errRes(413, "CSV dosyası 2 MB sınırını aşıyor.");
    const text = await file.text();
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) return errRes(400, "CSV satırı bulunamadı.");
    const headers = lines[0].split(",").map((h) => h.trim().toLowerCase());
    const valid_rows: Array<Record<string, unknown>> = [];
    const invalid_rows: Array<Record<string, unknown>> = [];
    const today = new Date().toISOString().slice(0, 10);

    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(",").map((c) => c.trim());
      const row: Record<string, string> = {};
      headers.forEach((h, idx) => {
        row[h] = cols[idx] || "";
      });
      const desc = row.description || row.aciklama || row["açıklama"] || "";
      const amt = row.amount || row.tutar || "";
      if (isCsvFormulaAttempt(desc)) {
        invalid_rows.push({ row: i + 1, reason: "Güvenlik: Formül enjeksiyonu şüphesi tespit edildi.", raw: desc });
        continue;
      }
      const minor = parseTurkishAmountToMinor(amt);
      if (!desc || !minor) {
        invalid_rows.push({ row: i + 1, reason: "Açıklama veya tutar geçersiz.", raw: lines[i] });
        continue;
      }
      valid_rows.push({
        description: sanitizeCsvCell(desc),
        amount_minor: minor,
        type: (row.type || row.tur || "expense").toLowerCase() === "income" ? "income" : "expense",
        category_slug: row.category || row.kategori || "other",
        currency: "TRY",
        occurred_at: (row.date || row.tarih || today).slice(0, 10),
      });
    }
    return NextResponse.json({
      filename: file.name,
      total_rows: valid_rows.length + invalid_rows.length,
      valid_rows,
      invalid_rows,
    });
  }

  if (method === "POST" && route === "/transactions/csv/confirm") {
    const body = await req.json().catch(() => ({ items: [] }));
    let imported = 0;
    let skipped = 0;
    for (const it of body.items || []) {
      const desc = sanitizeCsvCell(String(it.description || ""));
      const dup = store.transactions.some(
        (t) =>
          t.user_id === uid &&
          t.description === desc &&
          t.amount_minor === it.amount_minor &&
          t.occurred_at === it.occurred_at
      );
      if (dup) {
        skipped++;
        continue;
      }
      store.transactions.unshift({
        id: crypto.randomUUID(),
        user_id: uid,
        category_slug: CAT_MAP.has(it.category_slug) ? it.category_slug : "other",
        type: it.type === "income" ? "income" : "expense",
        description: desc,
        amount_minor: Number(it.amount_minor),
        currency: "TRY",
        occurred_at: String(it.occurred_at || new Date().toISOString().slice(0, 10)).slice(0, 10),
        is_approximate: false,
        source: "csv_import",
        created_at: new Date().toISOString(),
      });
      imported++;
    }
    writeTmpStore(store);
    const res = NextResponse.json({ imported_count: imported, skipped_duplicates: skipped });
    syncDataVault(res, store, uid);
    return res;
  }

  // Budgets
  if (method === "GET" && route === "/budgets") {
    const month = req.nextUrl.searchParams.get("period_month") || new Date().toISOString().slice(0, 7);
    const list = store.budgets
      .filter((b) => b.user_id === uid && b.period_month === month)
      .map((b) => {
        const spent = store.transactions
          .filter(
            (t) =>
              t.user_id === uid &&
              t.category_slug === b.category_slug &&
              t.type !== "income" &&
              t.occurred_at.startsWith(month)
          )
          .reduce((a, t) => a + t.amount_minor, 0);
        return {
          ...b,
          category_name_tr: CAT_MAP.get(b.category_slug)?.name_tr || "Diğer",
          spent_minor: spent,
          utilization_pct: b.limit_minor > 0 ? Math.round((spent * 1000) / b.limit_minor) / 10 : 0,
        };
      });
    return NextResponse.json(list);
  }

  if (method === "POST" && route === "/budgets") {
    const body = await req.json().catch(() => null);
    if (!body || !body.category_slug || !body.limit_minor) return errRes(422, "Geçersiz bütçe bilgisi.");
    const existing = store.budgets.find(
      (b) => b.user_id === uid && b.category_slug === body.category_slug && b.period_month === body.period_month
    );
    if (existing) {
      existing.limit_minor = body.limit_minor;
    } else {
      store.budgets.push({
        id: crypto.randomUUID(),
        user_id: uid,
        category_slug: body.category_slug,
        period_month: body.period_month,
        limit_minor: body.limit_minor,
        currency: body.currency || "TRY",
      });
    }
    writeTmpStore(store);
    const res = NextResponse.json({ ok: true }, { status: 201 });
    syncDataVault(res, store, uid);
    return res;
  }

  if (method === "DELETE" && route.startsWith("/budgets/")) {
    const id = segments[1];
    store.budgets = store.budgets.filter((b) => !(b.id === id && b.user_id === uid));
    writeTmpStore(store);
    const res = NextResponse.json({ message: "Bütçe silindi." });
    syncDataVault(res, store, uid);
    return res;
  }

  // Goals
  if (method === "GET" && route === "/goals") {
    const list = store.goals
      .filter((g) => g.user_id === uid)
      .map((g) => ({
        ...g,
        remaining_minor: Math.max(0, g.target_minor - g.current_minor),
        progress_pct:
          g.target_minor > 0 ? Math.min(100, Math.round((g.current_minor * 1000) / g.target_minor) / 10) : 0,
      }));
    return NextResponse.json(list);
  }

  if (method === "POST" && route === "/goals") {
    const body = await req.json().catch(() => null);
    if (!body || !body.title || !body.target_minor) return errRes(422, "Geçersiz hedef bilgisi.");
    const goal: StoredGoal = {
      id: crypto.randomUUID(),
      user_id: uid,
      title: String(body.title).trim(),
      target_minor: Number(body.target_minor),
      current_minor: Number(body.current_minor || 0),
      currency: body.currency || "TRY",
      target_date: body.target_date || null,
    };
    store.goals.unshift(goal);
    writeTmpStore(store);
    const res = NextResponse.json(goal, { status: 201 });
    syncDataVault(res, store, uid);
    return res;
  }

  if (method === "DELETE" && route.startsWith("/goals/")) {
    const id = segments[1];
    store.goals = store.goals.filter((g) => !(g.id === id && g.user_id === uid));
    writeTmpStore(store);
    const res = NextResponse.json({ message: "Hedef silindi." });
    syncDataVault(res, store, uid);
    return res;
  }

  // Analysis
  if (method === "POST" && route === "/analysis") {
    const body = await req.json().catch(() => null);
    const text = String(body?.text || "").trim();
    if (text.length < 3) return errRes(422, "Analiz için geçerli bir metin giriniz.");
    const currency = ["TRY", "USD", "EUR"].includes(body?.currency) ? body.currency : "TRY";
    const jobId = crypto.randomUUID();
    const result = runLocalAnalysisPipeline(jobId, text, currency);
    store.jobs.unshift({
      id: jobId,
      user_id: uid,
      status: result.status,
      currency,
      result,
      created_at: new Date().toISOString(),
    });
    writeTmpStore(store);
    return NextResponse.json(result, { status: 201 });
  }

  if (method === "POST" && segments[0] === "analysis" && segments[2] === "clarifications") {
    const jobId = segments[1];
    const job = store.jobs.find((j) => j.id === jobId && j.user_id === uid);
    if (!job) return errRes(404, "Analiz kaydı bulunamadı.");
    const body = await req.json().catch(() => ({}));
    const result = runLocalAnalysisPipeline(jobId, String(body.additional_text || ""), job.currency);
    job.result = result;
    job.status = result.status;
    writeTmpStore(store);
    return NextResponse.json(result);
  }

  if (method === "POST" && segments[0] === "analysis" && segments[2] === "save-transactions") {
    const jobId = segments[1];
    const job = store.jobs.find((j) => j.id === jobId && j.user_id === uid);
    if (!job) return errRes(404, "Kaydedilecek analiz sonucu bulunamadı.");
    let saved = 0;
    for (const it of job.result.extracted_items) {
      store.transactions.unshift({
        id: crypto.randomUUID(),
        user_id: uid,
        category_slug: it.category_slug,
        type: it.type,
        description: it.description,
        amount_minor: it.amount_minor,
        currency: it.currency,
        occurred_at: it.occurred_at,
        is_approximate: it.is_approximate,
        source: "ai_extraction",
        created_at: new Date().toISOString(),
      });
      saved++;
    }
    writeTmpStore(store);
    const res = NextResponse.json({ saved_count: saved, message: `${saved} işlem hesabınıza kaydedildi.` });
    syncDataVault(res, store, uid);
    return res;
  }

  if (method === "PATCH" && segments[0] === "recommendations" && segments[1]) {
    const recId = segments[1];
    const body = await req.json().catch(() => ({}));
    return NextResponse.json({ id: recId, user_decision: body.decision || "accepted" });
  }

  // Reports
  if (method === "GET" && route === "/reports") {
    return NextResponse.json(store.reports.filter((r) => r.user_id === uid));
  }

  if (method === "POST" && route === "/reports") {
    const body = await req.json().catch(() => null);
    const job = store.jobs.find((j) => j.id === body?.job_id && j.user_id === uid);
    if (!job) return errRes(404, "Rapor üretmek için tamamlanmış analiz bulunamadı.");
    const rep: StoredReport = {
      id: crypto.randomUUID(),
      user_id: uid,
      job_id: job.id,
      title: String(body?.title || "AI Finans Analiz Raporu"),
      period_label: new Date().toISOString().slice(0, 7),
      created_at: new Date().toISOString(),
    };
    store.reports.unshift(rep);
    writeTmpStore(store);
    const res = NextResponse.json({ ...rep, download_url: `/api/v1/reports/${rep.id}/download` }, { status: 201 });
    syncDataVault(res, store, uid);
    return res;
  }

  if (method === "GET" && segments[0] === "reports" && segments[2] === "download") {
    const rep = store.reports.find((r) => r.id === segments[1] && r.user_id === uid);
    if (!rep) return errRes(404, "Rapor bulunamadı veya erişim yetkiniz yok.");
    const job = store.jobs.find((j) => j.id === rep.job_id && j.user_id === uid);
    // Fallback to user's saved transactions if warm /tmp job was evicted
    const m =
      job?.result.metrics ??
      computeMetrics(
        store.transactions.filter((t) => t.user_id === uid),
        session.preferred_currency
      );
    const lines = [
      `Donem: ${rep.period_label} | Olusturulma: ${rep.created_at.slice(0, 10)}`,
      "------------------------------------------------------------",
      job?.result.executive_summary ||
        `Toplam gelir ${formatMinorTR(m.total_income_minor, m.currency)}, toplam cikis ${formatMinorTR(m.total_outflow_minor, m.currency)}, net nakit akisi ${formatMinorTR(m.net_cashflow_minor, m.currency)}.`,
      "",
      `Toplam Gelir: ${formatMinorTR(m.total_income_minor, m.currency)}`,
      `Toplam Cikis: ${formatMinorTR(m.total_outflow_minor, m.currency)}`,
      `Net Nakit Akisi: ${formatMinorTR(m.net_cashflow_minor, m.currency)}`,
      `Tasarruf Orani: %${m.savings_rate_pct.toFixed(1)}`,
    ];
    const pdfBuf = buildSimplePdfBuffer(`AI Finance Agent - ${rep.title}`, lines, m);
    return new NextResponse(new Uint8Array(pdfBuf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="ai-finance-rapor-${rep.id.slice(0, 8)}.pdf"`,
      },
    });
  }

  if (method === "DELETE" && route.startsWith("/reports/")) {
    const id = segments[1];
    store.reports = store.reports.filter((r) => !(r.id === id && r.user_id === uid));
    writeTmpStore(store);
    const res = NextResponse.json({ message: "Rapor silindi." });
    syncDataVault(res, store, uid);
    return res;
  }

  return errRes(404, "İstenen API uç noktası bulunamadı.");
}

export { handle as GET, handle as POST, handle as PATCH, handle as DELETE };
