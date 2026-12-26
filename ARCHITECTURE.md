# ARCHITECTURE.md — AI Finance Agent Sistem Mimarisi

**Sürüm:** 1.0 (FAZ 0 Tasarım Temeli)  
**Tarih:** 26 Aralık 2026  
**Kaynak Şartname:** `AI_Finance_Agent_Antigravity_Proje_Plani.md` (`PROJECT_PLAN.md`)

---

## 1. Yüksek Seviye Sistem Mimarisi

```mermaid
flowchart TD
    U["Kullanıcı (Web / Mobil Tarayıcı)"] --> WEB["Next.js 16 App Router (Vercel)"]
    WEB --> AUTH["Supabase Auth (@supabase/ssr Cookie Session)"]
    WEB --> API["FastAPI Backend API (Python 3.12+ / Vercel Runtime)"]
    API --> VALID["JWT Doğrulama + Rate Limit + Pydantic v2"]
    VALID --> JOB["Analysis Job / Vercel Workflow (Dayanıklı İş Akışı)"]
    JOB --> ORCH["LangGraph Orchestrator (AnalysisState)"]

    ORCH --> EX["1. Extraction Agent"]
    EX -->|Belirsiz Alan| CLARIFY["Kullanıcı Onay / Açıklama Bekleme"]
    CLARIFY --> EX
    EX -->|Net Veri| CAT["2. Categorization Agent"]
    CAT --> CALC["3. Deterministic Finance Engine (Decimal / Minor Unit)"]
    CALC --> AN["4. Financial Analysis Agent"]
    AN --> RISK["5. Risk & Anomaly Agent"]
    RISK --> SAVE["6. Savings Coach Agent"]
    SAVE --> CRIT["7. Critic / QA Agent"]
    CRIT -->|needs_revision| AN
    CRIT -->|approved| REP["8. Report Builder (Deterministik PDF + Özet)"]

    ORCH --> LLM["LLMProvider Adapter Katmanı"]
    LLM --> OAI["OpenAI (Responses API)"]
    LLM --> GEM["Google Gemini (google-genai Paid Tier)"]
    LLM --> ANT["Anthropic Claude (Messages API)"]

    API --> DB[("Supabase PostgreSQL + RLS")]
    ORCH --> DB
    REP --> STORE["Supabase Storage (Private Signed URL)"]
    DB --> WEB
```

---

## 2. Doğrulanmış Teknoloji Yığını (26 Aralık 2026)

| Katman | Teknoloji | Doğrulanmış Kararlı Sürüm | Notlar |
| :--- | :--- | :--- | :--- |
| **Web Frontend** | Next.js (App Router) + React | `Next.js 16.5.x`, `React 19` | TypeScript strict mode zorunlu |
| **UI & Stil** | Tailwind CSS + shadcn/ui | `Tailwind CSS v4.3.x` | Oxide engine, CSS-first `@theme` |
| **Grafikler** | Recharts | `v3.11.x` | Modern React uyumlu modüler motor |
| **Form & Validasyon** | React Hook Form + Zod | Güncel kararlı (FAZ 1 lockfile) | Türkçe sayı/para biçimi desteği |
| **Backend API** | Python + FastAPI | `Python 3.12+` (önerilen), `FastAPI 0.168.5` | `fastapi[standard]`; Python 3.10 desteği kalktı |
| **Veri Doğrulama** | Pydantic | `v2.12.x` | V1 desteği 2026 sonunda kalkıyor |
| **Agent Orkestrasyonu** | LangGraph | `v1.3.5` | Durumlu (stateful) graf + checkpoint |
| **LLM SDK'ları** | `openai`, `google-genai`, `anthropic` | `openai 3.72+`, `google-genai 3.11+`, `anthropic 2.25.0` | `google-generativeai` EOL (kullanılmaz) |
| **Veritabanı / Auth / Storage** | Supabase | PostgreSQL + `@supabase/ssr` | Publishable/Secret key modeli + zorunlu RLS |
| **Test Altyapısı** | Pytest + Vitest + Playwright | `Pytest 9.2.x`, `Vitest 5.1.x`, `Playwright 1.66.x` | Vitest 5 için Node.js ≥ 22.12.0 gerekli |
| **Kod Kalitesi** | Ruff, mypy, ESLint, Prettier | Güncel kararlı (FAZ 1 lockfile) | CI kapısı |
| **Dağıtım & İzleme** | Vercel + Sentry | Fluid Compute + Workflows | PII maskeli hata/performans izleme |

---

## 3. Monorepo Yapısı

```text
ai-finance-agent/
├── apps/
│   └── web/                      # Next.js 16 App Router (Vercel)
│       ├── app/
│       │   ├── (marketing)/      # Landing page, gizlilik, SSS
│       │   ├── (auth)/           # Giriş, kayıt, şifre sıfırlama
│       │   ├── (dashboard)/      # Dashboard, AI Asistan, İşlemler, Bütçe, Hedefler, Raporlar, Ayarlar
│       │   └── api/              # BFF / Vercel Workflow tetikleyicileri
│       ├── components/           # shadcn/ui ve ortak UI bileşenleri
│       ├── features/             # Özellik bazlı modüller
│       └── lib/                  # supabase (server/client), auth, api-client, formatters
├── services/
│   └── ai-backend/               # Python + FastAPI + LangGraph (uv ile yönetilir)
│       ├── app/
│       │   ├── api/              # v1 REST router'ları
│       │   ├── agents/           # Uzman ajan düğümleri
│       │   ├── workflows/        # LangGraph graf ve checkpoint mantığı
│       │   ├── prompts/          # Versiyonlu prompt şablonları
│       │   ├── llm/              # LLMProvider protokolü ve sağlayıcı adaptörleri
│       │   ├── finance/          # Deterministik Finance Engine (Decimal / minor unit)
│       │   ├── schemas/          # Pydantic v2 modelleri
│       │   ├── repositories/     # Supabase veri erişim katmanı
│       │   ├── security/         # JWT doğrulama, PII maskeleme, rate limit
│       │   └── main.py           # FastAPI ASGI entrypoint
│       └── tests/                # Pytest unit, integration ve evaluation testleri
├── packages/
│   └── shared-contracts/         # OpenAPI / JSON Schema / ortak tip tanımları
├── supabase/
│   ├── migrations/               # Sürümlenmiş SQL migration dosyaları
│   ├── seed.sql                  # Sentetik geliştirme verileri
│   └── tests/                    # RLS ve izolasyon testleri
├── docs/                         # Ek teknik dokümanlar ve ADR arşivi
├── .github/workflows/            # CI/CD (lint, type-check, test, RLS, secret scan)
├── .env.example
├── .gitignore
├── AGENTS.md
├── ARCHITECTURE.md
├── API_STRATEGY.md
├── DECISIONS.md
├── MODEL_MATRIX.md
├── STATUS.md
├── TASKS.md
└── package.json                  # pnpm workspace kökü
```

---

## 4. Vercel ve Supabase Entegrasyon Mimarisi

### 4.1 Vercel Dağıtım Stratejisi (Aşamalı Geçiş)
- **Seçenek A (MVP Başlangıcı — FAZ 1–10):**
  - `apps/web`: Next.js 16 Vercel üzerinde.
  - `services/ai-backend`: FastAPI uygulaması tek bir Vercel Python Function entrypoint (`app/main.py`) olarak dağıtılır.
  - Vercel Fluid Compute ile aktif CPU faturalandırması I/O (LLM/DB) bekleme sürelerinde durur. `maxDuration` Hobby planda 300s, Pro/Enterprise planda 800s (extended beta ile 1800s) olarak `vercel.json` içinde yapılandırılır.
- **Seçenek B (Üretim Ölçekleme — FAZ 16):**
  - Uzun süren çok ajanlı analizler tek HTTP isteğine sığdırılmaz; **Vercel Workflows** (TypeScript SDK) üzerinden adım adım dayanıklı (durable) iş akışına dönüştürülür. Her workflow adımı Python agent API'sini veya LangGraph adımını idempotent biçimde çağırır; ara durumlar Supabase PostgreSQL'de saklanır.

### 4.2 Supabase Güvenlik ve Veri Mimarisi
- **Kimlik Doğrulama:** Next.js tarafında `@supabase/ssr` ile cookie tabanlı SSR oturum yönetimi. Server ve browser client'ları kesin olarak ayrılır.
- **Anahtar Modeli:** İstemcide yalnızca `NEXT_PUBLIC_SUPABASE_URL` ve `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` kullanılır. `SUPABASE_SECRET_KEY` ve `SUPABASE_SERVICE_ROLE_KEY` yalnızca sunucuda tutulur; normal kullanıcı isteklerinde RLS bypass edilmez.
- **Veri İzolasyonu:** Tüm kullanıcı tablolarında (`profiles`, `financial_accounts`, `transactions`, `budgets`, `savings_goals`, `analysis_jobs`, `analysis_results`, `agent_runs`, `recommendations`, `imports`, `reports`, `user_consents`) `auth.uid() = user_id` esaslı Row Level Security (RLS) politikaları uygulanır.
- **Para Birimi Hassasiyeti:** Tüm parasal tutarlar PostgreSQL'de `amount_minor BIGINT` (TRY için kuruş) ve `currency CHAR(3)` olarak saklanır; Python'da `Decimal` ile işlenir.
- **Rapor Saklama:** PDF raporlar Supabase Storage'da private bucket'ta tutulur; indirme yalnızca sahiplik kontrolü sonrası kısa süreli signed URL ile yapılır.

---

## 5. Güvenlik, Gizlilik ve KVKK Sınırları

1. **Prompt Injection Savunması:** Kullanıcı metni güvenilmeyen veri olarak izole edilir; sistem prompt'ları kullanıcı girdisiyle birleştirilmez, şema tabanlı mesaj rolleri kullanılır.
2. **PII Minimizasyonu:** Ad, e-posta, kart/IBAN/kimlik bilgileri LLM bağlamına gönderilmez; log ve Sentry kayıtlarında maskelenir.
3. **Model Sağlayıcı Veri Politikası:** Google Gemini için yalnızca **Paid Tier** kullanılır (Free Tier verileri model eğitiminde kullanılabildiği için yasaktır).
4. **Finansal Sorumluluk Sınırı:** Platform finansal farkındalık ve bütçe karar destek aracıdır; yatırım, kredi veya vergi tavsiyesi vermez. Her analiz ve PDF raporda yasal uyarı (disclaimer) yer alır.
5. **Kullanıcı Hakları (KVKK):** Veri dışa aktarma (export), hesap/veri silme ve açık rıza kayıtları (`user_consents`) mimarinin parçasıdır.
