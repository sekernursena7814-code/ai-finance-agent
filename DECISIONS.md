# DECISIONS.md — Teknik Karar Kayıtları (ADR)

Bu dosya, **AI Finance Agent** projesinin mimari ve teknolojik kararlarını gerekçeleri ve etkileriyle birlikte kayıt altına alır.

---

## ADR-001: Frontend İçin Next.js App Router Seçimi (Streamlit Kullanılmaması)
- **Durum:** Onaylandı (FAZ 0)
- **Karar:** Arayüz `Next.js 16 (App Router) + React 19 + TypeScript (strict) + Tailwind CSS v4 + shadcn/ui + Recharts v3` ile geliştirilecektir. Streamlit kullanılmayacaktır.
- **Gerekçe:** Gerçek kullanıcıların kullanacağı, SSR kimlik doğrulamalı, mobil uyumlu, erişilebilir, yüksek performanslı fintech/SaaS arayüzü ve Vercel native dağıtımı için Next.js üretim standardıdır.
- **Etkisi:** Node.js ≥ 22.12.0 ve pnpm kurulumu gerektirir; backend ile net API/BFF ayrımı zorunlu olur.

## ADR-002: Monorepo ve Paket Yönetimi (`pnpm` + `uv`)
- **Durum:** Onaylandı (FAZ 0)
- **Karar:** Frontend (`apps/web`), Python backend (`services/ai-backend`), ortak şemalar (`packages/shared-contracts`) ve Supabase migration'ları (`supabase/`) tek bir GitHub monorepo'sunda yönetilecektir. JS/TS tarafında `pnpm`, Python tarafında `uv` kullanılacaktır.
- **Gerekçe:** API sözleşmelerinin ve faz tabanlı geliştirmenin tek repo içinde tutarlı kalması; `pnpm` ve `uv` ile hızlı, lockfile tabanlı tekrarlanabilir kurulumlar.
- **Not:** Yerel ortamda Python `3.14.10` kurulu olsa da FastAPI/Pydantic/LangGraph ve Vercel Python runtime uyumluluğu için `uv` üzerinden **Python 3.12** (veya tüm bağımlılık wheel'ları doğrulandıktan sonra 3.13/3.14) sabitlenecektir.

## ADR-003: Aşamalı Vercel Dağıtımı (Seçenek A → Seçenek B)
- **Durum:** Onaylandı (FAZ 0)
- **Karar:** MVP aşamasında (FAZ 1–10) Next.js + Vercel Python runtime üzerinde FastAPI (Seçenek A) ile başlanacak; çok ajanlı analizlerin uzun sürme ve dayanıklılık ihtiyacı arttığında TypeScript **Vercel Workflows** ile adım adım orkestrasyona (Seçenek B) geçilecektir.
- **Gerekçe:** Başlangıçta gereksiz mikroservis karmaşasından kaçınmak, aynı zamanda Vercel Fluid Compute (`maxDuration`) ve durable workflow mimarisine pürüzsüz geçiş yolu bırakmak.

## ADR-004: Deterministik Finance Engine ve Parasal Hassasiyet
- **Durum:** Onaylandı (FAZ 0)
- **Karar:** Toplam gelir/gider, net nakit akışı, kategori oranları, bütçe sapması, tasarruf oranı, borç yükü ve hedef hesapları **kesinlikle LLM'ye bırakılmayacak**, Python'da yazılan deterministik `Finance Engine` tarafından `Decimal` ve veritabanında `BIGINT` (`amount_minor`, TRY için kuruş) ile hesaplanacaktır.
- **Gerekçe:** LLM'ler aritmetik hatalar ve halüsinasyon üretebilir; binary `float` yuvarlama hataları finansal uygulamalarda kabul edilemez.

## ADR-005: Çoklu LLM Sağlayıcı Adaptörü ve 26 Aralık 2026 Doğrulanmış Model Güncellemesi
- **Durum:** Onaylandı (FAZ 0 — Resmî dokümantasyon doğrulamasına dayalı revizyon)
- **Karar:** Tüm ajanlar yalnızca `LLMProvider` soyut arayüzünü çağıracaktır. `PROJECT_PLAN.md`'deki model listesi 26 Aralık 2026 resmî doğrulamalarına göre aşağıdaki şekilde güncellenmiştir:
  1. **`gemini-4-argon` kaldırıldı:** 15 Aralık 2026'da deprecated edildiği ve yeni projelerce çağrılamadığı için yerine **`gemini-4-neon`** (dengeli) ve **`gemini-4-carbon`** (derin muhakeme) atanmıştır.
  2. **`gemini-3.8-flash` bütçe uyarısı:** Tanıtım fiyatı 31 Aralık 2026'da bittiği için 1 Ocak 2027 sonrası kalıcı tarife ($1.50 / $7.50) baz alınmış, yüksek hacimli çıkarım için **`gemini-3.5-flash-lite`** ($0.30 / $2.50) birincil ekonomik seçenek olarak eklenmiştir.
  3. **OpenAI Responses API & Reasoning Kısıtları:** Yeni projeler için `openai` 3.72+ ile `/v1/responses` (`client.responses.parse`) kullanılacaktır. `gpt-6.2-sol` ve `gpt-6.3-astra` için `reasoning.effort="none"` ve manuel `temperature`/`top_p` gönderilmeyecektir.
  4. **Anthropic 5.6 Structured Outputs v2 Koruması:** `claude-sonnet-5-6` ve `claude-opus-5-6` için `stop_reason == "schema_enforcement_failed"` kontrolü, otomatik retry/fallback ve JSON Schema temizliği (`nullable` yerine `["string", "null"]`) adaptörde zorunlu kılınmıştır.
  5. **Google SDK:** EOL olan `google-generativeai` kesinlikle kullanılmayacak, yalnızca `google-genai` (v3.11+) kullanılacaktır.

## ADR-006: Supabase SSR Kimlik Doğrulama, RLS ve Anahtar Ayrımı
- **Durum:** Onaylandı (FAZ 0)
- **Karar:** Next.js `@supabase/ssr` ile cookie tabanlı oturum yönetecek; FastAPI her istekte Supabase JWT doğrulayacak; istemciden gelen `user_id` asla güvenilmeyecektir. Tüm kullanıcı tablolarında RLS etkinleştirilecek ve CI içinde iki test kullanıcısıyla izolasyon testi koşturulacaktır.
- **Gerekçe:** IDOR ve yatay yetki yükseltme açıklarını veritabanı katmanında engellemek.

## ADR-007: Gizlilik, Paid Tier Zorunluluğu ve MVP Kapsam Sınırı
- **Durum:** Onaylandı (FAZ 0)
- **Karar:** Gemini API yalnızca Paid Tier üzerinden kullanılacak; PII verileri LLM bağlamından ve loglardan çıkarılacak; MVP'de banka bağlantısı, ödeme, para transferi veya yatırım işlemi yer almayacaktır.
- **Gerekçe:** Finansal veri gizliliği, KVKK uyumluluğuna hazırlık ve hukuki sorumluluk sınırının korunması.
