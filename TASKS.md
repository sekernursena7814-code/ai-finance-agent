# TASKS.md — Fazlara ve Ajanlara Göre Görev Listesi

Her faz sonunda kabul kriterleri doğrulanır, testler çalıştırılır, `STATUS.md` güncellenir ve kullanıcı onayı alınmadan bir sonraki faza geçilmez.

---

## FAZ 0 — Proje Keşfi ve Teknik Kararlar *(Tamamlandı — Onay Bekliyor)*
- [x] **[Agent 0]** `PROJECT_PLAN.md` şartnamesini ve proje klasörünü incele.
- [x] **[Agent 0]** 6 uzman alt ajanı tanımla ve görev sınırlarını belirle.
- [x] **[Agent 1]** OpenAI, Google Gemini ve Anthropic Claude güncel modellerini, fiyatlarını, SDK'larını ve deprecation listelerini resmî dokümantasyonlardan doğrula.
- [x] **[Agent 0]** Çekirdek teknoloji sürümlerini (Next.js 16, React 19, Tailwind 4, Recharts 3, FastAPI, Pydantic v2, LangGraph, Pytest, Vitest, Playwright, Vercel Python/Workflows) doğrula.
- [x] **[Agent 0]** `AGENTS.md`, `ARCHITECTURE.md`, `DECISIONS.md`, `STATUS.md`, `TASKS.md`, `MODEL_MATRIX.md`, `API_STRATEGY.md`, `.env.example` dosyalarını oluştur.
- [ ] **[Kullanıcı + Agent 5]** Eksik yerel araçları (`Node.js ≥ 22.12`, `pnpm`, `uv`) kur, Git/GitHub reposunu oluştur, Supabase/Vercel/LLM hesaplarını hazırla ve FAZ 0'ı onayla.

## FAZ 1 — Monorepo ve Geliştirme Ortamı
- [ ] **[Agent 5]** Git repo init, `.gitignore`, pnpm workspace kökü ve `packages/shared-contracts` iskeletini kur.
- [ ] **[Agent 4]** `apps/web` Next.js 16 + TypeScript (strict) + Tailwind CSS v4 + shadcn/ui + ESLint + Prettier kurulumunu yap.
- [ ] **[Agent 2]** `services/ai-backend` Python (`uv`, Python 3.12+) + FastAPI + Pydantic v2 + Ruff + mypy kurulumunu ve `GET /api/v1/health` endpoint'ini oluştur.
- [ ] **[Agent 6]** İlk smoke testleri (Pytest + Vitest) çalıştır ve build doğrulamasını yap.

## FAZ 2 — Supabase ve Kimlik Doğrulama (SSR + RLS)
- [ ] **[Agent 2]** `profiles` ve `user_consents` migration'larını (`supabase/migrations/`) ve RLS politikalarını yaz.
- [ ] **[Agent 4]** `@supabase/ssr` ile server/browser client ayrımını, middleware oturum yenilemeyi ve kayıt/giriş/çıkış/şifre sıfırlama ekranlarını geliştir.
- [ ] **[Agent 5]** Publishable/secret key ayrımını ve dashboard route korumasını denetle.
- [ ] **[Agent 6]** İki ayrı test kullanıcısıyla RLS veri izolasyonu ve yetkisiz erişim testlerini çalıştır.

## FAZ 3 — Finans Veri Modeli ve Manuel İşlemler
- [ ] **[Agent 2]** `financial_accounts`, `categories`, `transactions`, `budgets`, `savings_goals` migration'larını (`amount_minor BIGINT`), RLS politikalarını ve `seed.sql` dosyasını oluştur.
- [ ] **[Agent 2]** Manuel işlem CRUD API'lerini (`/api/v1/transactions`, `/budgets`, `/goals`) ve sahiplik kontrollerini yaz.
- [ ] **[Agent 4]** Manuel gelir/gider formu, işlem listesi, filtreleme, düzenleme/silme ekranlarını geliştir.
- [ ] **[Agent 6]** Para birimi, tarih ve sahiplik validasyon testlerini yaz.

## FAZ 4 — Deterministik Finance Engine
- [ ] **[Agent 2]** `services/ai-backend/app/finance/` altında toplam gelir/gider, net nakit akışı, kategori dağılımı, bütçe sapması, tasarruf oranı, hedef ve borç yükü hesaplarını `Decimal`/minor-unit ile geliştir.
- [ ] **[Agent 6]** Yuvarlama, sıfıra bölme, boş dönem, negatif bakiye ve çoklu dönem karşılaştırma unit testlerini yaz.

## FAZ 5 — LLM Provider Adapter Katmanı
- [ ] **[Agent 3]** `LLMProvider` protokolünü, OpenAI (Responses API) birincil adaptörünü ve Google Gemini (`google-genai`) / Anthropic (`anthropic` Structured Outputs v2 korumalı) yedek adaptörlerini geliştir.
- [ ] **[Agent 3]** Timeout, exponential backoff retry, rate-limit, token/maliyet kaydı ve güvenli hata normalizasyonunu ekle.
- [ ] **[Agent 5]** API key maskeleme ve log güvenliği denetimini yap.
- [ ] **[Agent 6]** Eksik/hatalı API key, bozuk JSON, `schema_enforcement_failed` ve timeout mock testlerini yaz.

## FAZ 6 — İlk Ajan: Intake & Extraction Agent
- [ ] **[Agent 3]** Extraction Pydantic şemasını, `prompts/base.py` ve `prompts/extraction.py` dosyalarını ve structured output çağrısını geliştir.
- [ ] **[Agent 3]** Belirsiz tarih/para birimi tespiti, `is_approximate` işaretleme, duplicate adayı ve clarification sorusu üretimini ekle.
- [ ] **[Agent 6]** Türkçe örnek metinlerle extraction unit ve evaluation testlerini yaz.

## FAZ 7 — Categorization Agent
- [ ] **[Agent 3]** Kategori sözlüğü entegrasyonunu, `prompts/categorization.py` dosyasını ve düşük confidence → `other` / kullanıcı onayı akışını geliştir.
- [ ] **[Agent 2]** Kullanıcı kategori düzeltmelerinin kalıcı kaydedilmesini sağla.
- [ ] **[Agent 6]** Türkçe işlem açıklamalarıyla doğruluk ve düşük confidence testlerini yaz.

## FAZ 8 — LangGraph Orchestrator
- [ ] **[Agent 3]** `AnalysisState`, tüm graph node'ları, clarification conditional edge, checkpoint/persistence, idempotency ve retry/failure akışlarını geliştir.
- [ ] **[Agent 2]** `analysis_jobs`, `analysis_results`, `agent_runs` tablolarını ve repository katmanını ekle.
- [ ] **[Agent 6]** Duraklatma/devam (clarification), hata kurtarma ve mükerrer çalıştırma (idempotency) testlerini yaz.

## FAZ 9 — Analysis, Risk, Savings Coach ve Critic Ajanları
- [ ] **[Agent 3]** `prompts/analysis.py`, `risk.py`, `savings.py`, `critic.py` ve ilgili node'ları geliştir; etki tahminlerini Finance Engine ile sınırla.
- [ ] **[Agent 2]** `recommendations` tablosu ve kullanıcı kabul/ret/erteleme uçlarını ekle.
- [ ] **[Agent 6]** Olmayan dönem trendi engelleme, halüsinasyon yakalama ve Critic revizyon döngüsü testlerini yaz.

## FAZ 10 — FastAPI Servis Katmanı
- [ ] **[Agent 2]** Supabase JWT doğrulama middleware'i, rate limit, request ID, standart hata formatı ve tüm `/api/v1/analysis*`, `/dashboard/summary` endpoint'lerini tamamla.
- [ ] **[Agent 6]** API entegrasyon, yetkisiz erişim (IDOR) ve OpenAPI şema testlerini çalıştır.

## FAZ 11 — Next.js Kullanıcı Arayüzü
- [ ] **[Agent 4]** Landing page, Dashboard kartları ve Recharts grafikleri, AI Finans Asistanı formu, canlı adım göstergesi, Analiz Sonucu, Bütçe/Hedefler, Raporlar ve Ayarlar sayfalarını geliştir.
- [ ] **[Agent 4]** Mobil uyum, erişilebilirlik (klavye/ARIA), loading/empty/error durumları ve Türkçe sayı biçimlerini uygula.
- [ ] **[Agent 6]** Vitest bileşen testleri ve temel Playwright akışlarını çalıştır.

## FAZ 12 — CSV İçe Aktarma
- [ ] **[Agent 2 & Agent 4]** Boyut/satır sınırlı CSV parser, sütun eşleştirme ve önizleme ekranı, onaylı kayıt, duplicate kontrolü ve `imports` geçmişi.
- [ ] **[Agent 5 & Agent 6]** CSV formula injection (`=`, `+`, `-`, `@`) ve zararlı dosya testleri.

## FAZ 13 — Raporlama ve PDF
- [ ] **[Agent 3 & Agent 2]** `Report Agent` + deterministik Türkçe karakter destekli PDF üretimi, Supabase Storage private bucket yükleme ve kısa süreli signed URL endpoint'i.
- [ ] **[Agent 4]** Rapor geçmişi, dönem filtresi, indirme ve silme arayüzü.
- [ ] **[Agent 6]** Sayı tutarlılığı (Dashboard = PDF), Türkçe karakter ve sahiplik testleri.

## FAZ 14 — Güvenlik ve Gizlilik
- [ ] **[Agent 5]** Secret scan CI adımı, CORS/CSP, rate limit, PII log maskeleme, API key rotation ve veri saklama/silme prosedürleri.
- [ ] **[Agent 2 & Agent 4]** Veri dışa aktarma (export) ve hesap/veri silme akışları; KVKK aydınlatma ve rıza metinleri hazırlığı.
- [ ] **[Agent 6]** Prompt injection, IDOR, RLS ve secret exposure güvenlik testleri.

## FAZ 15 — Test ve Kalite Güvence
- [ ] **[Agent 6]** En az 50 sentetik Türkçe örnekli agent evaluation seti, 15 zorunlu uç senaryo testi, Playwright tam E2E suite ve eş zamanlı performans/timeout testleri.

## FAZ 16 — Vercel ve Production Dağıtımı
- [ ] **[Agent 5]** GitHub → Vercel bağlantısı, `apps/web` ve Python FastAPI yapılandırması, bölge hizalama (Vercel ↔ Supabase), `maxDuration` / Vercel Workflows doğrulaması, Sentry ve HTTPS/domain.
- [ ] **[Agent 6]** Production smoke testleri.

## FAZ 17 — GitHub, Dokümantasyon ve Teslim
- [ ] **[Agent 0 & Agent 5]** Final `README.md`, kurulum rehberi, mimari diyagram, ekran görüntüleri, sentetik demo verileri, CI yeşil doğrulaması ve GitHub release/tag.
