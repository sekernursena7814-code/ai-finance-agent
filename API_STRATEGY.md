# API_STRATEGY.md — LLM Sağlayıcıları ve Model Stratejisi

**Doğrulama Tarihi:** 26 Aralık 2026  
**Kaynak:** OpenAI, Google Gemini ve Anthropic Claude resmî API dokümantasyonları (Agent 1 doğrulaması).

---

## 1. Sağlayıcıdan Bağımsız Mimari (`LLMProvider` Adapter)

- Hiçbir ürün ajanı doğrudan `openai`, `google-genai` veya `anthropic` SDK'sını import etmeyecektir.
- Tüm çağrılar `services/ai-backend/app/llm/` altındaki `LLMProvider` protokolünden geçecektir.
- Model kimlikleri koda gömülmez; ortam değişkenleri (`.env`) üzerinden profillere (`extraction`, `categorization`, `analysis`, `risk`, `savings`, `critic`, `report`) bağlanır.
- API anahtarı tanımlı olmayan bir sağlayıcı uygulamanın açılmasını engellemez; yalnızca o sağlayıcı aktif olarak seçilirse anlaşılır bir yapılandırma hatası (`PROVIDER_NOT_CONFIGURED`) döner.
- Geçersiz model kimliği durumunda sistem sessizce rastgele başka bir modele geçmez; yapılandırma hatasını açıkça raporlar.

---

## 2. Doğrulanmış Sağlayıcı Detayları ve SDK Standartları

### 2.1 OpenAI (Önerilen MVP Birincil Sağlayıcı)
- **Resmî Python SDK:** `openai` (`>=3.72.0`)
- **API Katmanı:** `/v1/responses` (**Responses API**) — Pydantic ile yapılandırılmış çıktı için `client.responses.parse(model=..., input=[...], text_format=Schema)`.
- **Doğrulanmış Aktif Modeller (≤272K context, USD / 1M token):**
  - `gpt-6-luna`: $0.10 input / $0.50 output (cached $0.01) — ~1.05M context, 128K output. `reasoning.effort`: `none..max`.
  - `gpt-6.1-terra`: $1.00 input / $5.00 output (cached $0.05) — görsel/metin, verimli denetim.
  - `gpt-6.2-sol`: $2.00 input / $10.00 output (cached $0.10) — ana analiz ve muhakeme. **`reasoning.effort="none"` HTTP 400 verir!**
  - `gpt-6.3-astra`: $8.00 input / $40.00 output (cached $0.40) — üst seviye kritik denetim. **`reasoning.effort="none"` HTTP 400 verir!**
- **Parametre Kuralı:** Reasoning aktif modellerde (`gpt-6.2-sol`, `gpt-6.3-astra`) `temperature` ve `top_p` parametreleri gönderilmez (HTTP 400 riski). 272K token üstü isteklerde uzun bağlam tarifesi tüm isteğe uygulanır (input 2×, output 1.5×).

### 2.2 Google Gemini (Önerilen İkincil / Multimodal Sağlayıcı)
- **Resmî Python SDK:** `google-genai` (`>=3.11.1`, `from google import genai`) — **Eski `google-generativeai` 30 Kasım 2025'te EOL oldu, kesinlikle kullanılmaz.**
- **Tier Politikası:** **Paid Tier ZORUNLUDUR.** Free Tier verileri Google ürün geliştirme amaçlı kullanılabildiğinden finansal verilerde yasaktır.
- **Doğrulanmış Aktif Modeller (Paid Tier, USD / 1M token):**
  - `gemini-3.5-flash-lite`: $0.30 input / $2.50 output (1M context, 64K output).
  - `gemini-3.8-flash`: ≤31 Ara 2026 tanıtım $0.75 / $3.75 → **1 Oca 2027 sonrası $1.50 / $7.50** (bütçe planlamasında 2027 fiyatı esas alınır).
  - `gemini-helium`: $1.50 input / $7.50 output (eski `gemini-4-hydrogen` yerine).
  - `gemini-4-neon`: $3.00 input / $15.00 output (düşük gecikmeli dengeli üst model).
  - `gemini-4-carbon`: $4.00 input / $20.00 output (amiral gemisi derin muhakeme).
- **KRİTİK DEPRECATION:** `PROJECT_PLAN.md`'de listelenen **`gemini-4-argon` 15 Aralık 2026'da deprecated edilmiştir** ve yeni projelerce çağrılamaz. Yerine `gemini-4-neon` veya `gemini-4-carbon` kullanılır.
- **Structured Outputs:** `response_mime_type="application/json"` ve `response_schema=PydanticModel` birlikte geçilir. Düşünme kontrolü `types.ThinkingConfig(thinking_level=...)` ile yapılır.

### 2.3 Anthropic Claude (Önerilen Üçüncül / Çapraz Denetim Sağlayıcısı)
- **Resmî Python SDK:** `anthropic` (`>=2.25.0`)
- **Structured Outputs:** `client.messages.parse(..., output_format=Schema)` veya `output_config={"format": {"type": "json_schema", "schema": ...}}`.
- **Doğrulanmış Aktif Modeller (USD / 1M token):**
  - `claude-haiku-5-5`: $0.10 / $0.50 (≤100K token); >100K'da $0.50 / $2.50.
  - `claude-sonnet-5-6`: $2.00 / $10.00 (cache read $0.10, 0.05×).
  - `claude-opus-5-6`: $4.00 / $20.00 (yüksek doğruluklu Critic / çapraz denetim).
- **KRİTİK 5.6 KISITI (Structured Outputs v2):**
  1. `claude-sonnet-5-6` ve `claude-opus-5-6` şemayı bozarsa HTTP 200 ile `stop_reason == "schema_enforcement_failed"` dönebilir (ve token faturalanır). Adaptör bu durumu açıkça yakalayıp en fazla 1 kez şema onarımı/retry veya fallback sağlayıcıya yönlendirme yapmalıdır.
  2. JSON Schema içinde OpenAPI `nullable` ve `json_schema_extra` kullanılamaz (`400 Bad Request` verir); `"type": ["string", "null"]` kullanılmalıdır.

---

## 3. Kullanımdan Kaldırılmış (Yasaklı) Modeller ve SDK'lar

Aşağıdaki kimlikler projede **kesinlikle kullanılmayacaktır**:
- **OpenAI:** `gpt-3.5-*`, `gpt-4-*` (eski snapshot'lar), `gpt-4o*` / `gpt-4.1*` (14 Oca 2027'de kapanıyor), `o1*`, `o3*`, `gpt-5` / `gpt-5-mini` / `gpt-5-nano` / `gpt-5-pro` (11 Ara 2026'da kapatıldı), `v1/prompts`.
- **Google:** `google-generativeai` SDK (EOL), `gemini-1.5-*`, `gemini-2.0-*`, `gemini-2.5-*`, **`gemini-4-argon`** (15 Ara 2026 deprecated).
- **Anthropic:** `claude-sonnet-4-0` (`claude-sonnet-4-20250514`), `claude-sonnet-4-5-20250929`.

---

## 4. Maliyet Kontrolü, Retry ve Dayanıklılık Politikası

1. **Bağlam Minimizasyonu:** Her ajana yalnızca kendi görevi için gerekli alanlar gönderilir; ham kullanıcı profili/PII gönderilmez.
2. **Ajan Çağrı Bütçesi:** Standart analiz başına maksimum 7–8 LLM çağrısı (Critic revizyonu en fazla 1 döngü). Sonsuz döngü yasaktır.
3. **Retry Politikası:**
   - Geçici ağ/5xx hatası: Sınırlı exponential backoff (maks. 2–3 deneme).
   - `429 Rate Limit`: `Retry-After` başlığına uyulur; eşik aşılırsa yedek sağlayıcıya veya kontrollü hataya düşülür.
   - Bozuk JSON / `schema_enforcement_failed`: En fazla 1 kez schema repair retry; başarısızsa `needs_review`.
   - `401/403` yetkisiz anahtar veya `404` geçersiz model ID: Retry yapılmaz, anında hata döner.
4. **Ölçüm:** Her `agent_runs` kaydında `model_provider`, `model_id`, `latency_ms`, `token_usage` (input/output/cached/reasoning) ve `estimated_cost` kaydedilir.
5. **Sağlayıcı Panel Limitleri:** Üretim öncesi her sağlayıcı panelinde aylık hard spending cap ve uyarı eşikleri tanımlanacaktır.
