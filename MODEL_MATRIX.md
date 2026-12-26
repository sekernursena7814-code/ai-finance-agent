# MODEL_MATRIX.md — Ajan, Görev ve Model Eşleştirmesi

Bu belge iki ayrı model katmanını **birbirine karıştırmadan** açıkça tanımlar:
- **Katman A:** Antigravity içinde projeyi geliştiren yazılım mühendisliği ajanlarının (subagents) modelleri.
- **Katman B:** AI Finance Agent uygulamasının çalışma zamanında (runtime) çağıracağı LLM sağlayıcı API modelleri.

---

## Katman A — Antigravity Geliştirme Ajanları Model Matrisi

Antigravity `invoke_subagent` aracı `inherit`, `pro`, `flash` ve `flash_lite` model kademelerini destekler. Görev karmaşıklığına göre maliyet/kalite dengeli atama:

| Ajan | Subagent Adı | Antigravity Model Seçimi | Alternatif / Fallback | Gerekçe |
| :--- | :--- | :---: | :---: | :--- |
| **AGENT 0** | *(Ana Orchestrator)* | **Aktif Oturum Modeli (Yüksek Muhakeme)** | `pro` | Mimari kararlar, faz yönetimi, çakışma önleme ve çıktı entegrasyonu için uzun bağlam ve güçlü muhakeme gerekir. |
| **AGENT 1** | `ai-research-specialist` | **`pro`** | `inherit` | Çoklu resmî dokümantasyon karşılaştırması, fiyat/limit/deprecation analizi ve sıfır halüsinasyon doğruluğu gerektirir. |
| **AGENT 2** | `backend-db-specialist` | **`pro`** | `inherit` | FastAPI, Supabase PostgreSQL şeması, RLS güvenlik politikaları ve sıfır hatalı deterministik Finance Engine kodu için yüksek teknik kodlama gücü gerekir. |
| **AGENT 3** | `multi-agent-ai-engineer` | **`pro`** | `inherit` | LangGraph durum yönetimi, checkpoint/idempotency, çoklu LLM adaptörü ve prompt injection dayanıklılığı en karmaşık mühendislik alanıdır. |
| **AGENT 4** | `frontend-uiux-specialist` | **`inherit`** | `pro` | Next.js 16 App Router, TypeScript strict, Tailwind v4, shadcn/ui ve Recharts bileşenleri için güçlü kodlama ve UI tutarlılığı dengesi sağlar. |
| **AGENT 5** | `devops-security-engineer` | **`pro`** | `inherit` | RLS denetimi, secret güvenliği, Vercel Workflows/Runtime sınırları, CORS/CSP ve KVKK analizi yüksek muhakeme gerektirir. |
| **AGENT 6** | `qa-test-engineer` | **`flash`** | `inherit` | Tekrarlı unit/API test yazımı, sentetik Türkçe veri seti üretimi ve regresyon doğrulamasında hızlı ve ekonomik yürütme sağlar; karmaşık güvenlik testlerinde `inherit`/`pro`'ya yükseltilebilir. |

---

## Katman B — Uygulama Çalışma Zamanı (Runtime) LLM API Model Matrisi

*(26 Aralık 2026 tarihli resmî OpenAI, Google Gemini ve Anthropic dokümantasyonlarından doğrulanmıştır. Fiyatlar USD / 1M token; `gemini-3.8-flash` için 1 Ocak 2027 kalıcı tarifesi gösterilmiştir.)*

| Runtime Ajan | Görev Özeti | Birincil Model (Maliyet/Kalite) | Yedek (Fallback) Model | Kritik Teknik Kısıt / Not |
| :--- | :--- | :--- | :--- | :--- |
| **1. Extraction Agent** | Serbest metin / ekstre verisinden yapılandırılmış işlem çıkarma | `gpt-6-luna` ($0.10 / $0.50) *(metin)*<br>`gemini-3.5-flash-lite` ($0.30 / $2.50) *(belge/PDF)* | `gemini-3.8-flash` ($1.50 / $7.50, 1 Oca 2027+) veya `gpt-6.1-terra` ($1.00 / $5.00) | MVP'de serbest metin için `gpt-6-luna` çok ekonomik ve hızlıdır. Gemini kullanıldığında **Paid Tier zorunlu**. |
| **2. Categorization Agent** | İşlemleri standart kategori sözlüğüne ayırma + confidence | `gpt-6-luna` ($0.10 / $0.50) | `claude-haiku-5-5` ($0.10 / $0.50 ≤100K) | Yüksek hacimde Batch API (%50) ve prefix caching ($0.01) avantajı. Haiku 5.5'te 100K token altı kalınmalı. |
| **Finance Engine** | Toplam, oran, bakiye, bütçe sapması, hedef hesabı | **LLM YOK (Deterministik Python)** | — | `Decimal` / `amount_minor` (`BIGINT`). Asla LLM'ye devredilmez. |
| **3. Financial Analysis Agent** | Hesaplanmış metriklerden kanıta dayalı içgörü üretimi | `gpt-6.2-sol` ($2.00 / $10.00) | `claude-sonnet-5-6` ($2.00 / $10.00) | `gpt-6.2-sol` için `reasoning.effort="none"` gönderilmez (`medium` kullanılır), `temperature` boş bırakılır. |
| **4. Risk & Anomaly Agent** | Anomali, tekrar, yüksek borç yükü ve çelişki tespiti | `gemini-4-neon` ($3.00 / $15.00) *(eski `gemini-4-argon` yerine)* | `claude-opus-5-6` ($4.00 / $20.00) veya `gpt-6.2-sol` ($2.00 / $10.00) | **`gemini-4-argon` 15 Ara 2026'da deprecated oldu!** MVP tek sağlayıcı fazında `gpt-6.2-sol`, çoklu sağlayıcıda `gemini-4-neon` / `gemini-4-carbon`. |
| **5. Savings Coach Agent** | Yargılamayan, ölçülebilir, hedefe bağlı tasarruf önerileri | `claude-sonnet-5-6` ($2.00 / $10.00) | `gpt-6.2-sol` ($2.00 / $10.00) | Anthropic 5.6'da `schema_enforcement_failed` yakalama ve temiz JSON şema (`nullable` yok) zorunlu. |
| **6. Critic / QA Agent** | Sayısal tutarlılık, halüsinasyon ve tavsiye sınırı denetimi | `gpt-6.1-terra` ($1.00 / $5.00) *(hızlı/ekonomik)* veya çapraz sağlayıcı `claude-opus-5-6` ($4.00 / $20.00) | `gemini-4-carbon` ($4.00 / $20.00) veya `gpt-6.3-astra` ($8.00 / $40.00) | Çapraz sağlayıcı denetimi (üretici OpenAI → denetçi Claude/Gemini) korelasyonlu hataları azaltır. |
| **7. Report Agent** | Onaylı analizden Türkçe yönetici/kullanıcı özet metni | `gpt-6.2-sol` ($2.00 / $10.00) veya `claude-sonnet-5-6` ($2.00 / $10.00) | `gemini-helium` ($1.50 / $7.50) | Grafikler ve tablolar deterministik şablondan üretilir; LLM yalnızca açıklama metni yazar. |

### MVP Tek Sağlayıcı Başlangıç Profili (FAZ 5–9)
`PROJECT_PLAN.md` Bölüm 3.3 gereği MVP'de karmaşıklığı azaltmak için **birincil sağlayıcı olarak OpenAI** (`gpt-6-luna` + `gpt-6.2-sol` + `gpt-6.1-terra`) ile başlanıp `LLMProvider` testleri tamamlanacak; ardından **ikinci sağlayıcı olarak Google Gemini** (`gemini-3.5-flash-lite` / `gemini-4-neon`) ve **üçüncü sağlayıcı olarak Anthropic** (`claude-sonnet-5-6` / `claude-opus-5-6`) yedek/çapraz denetçi olarak etkinleştirilecektir.
