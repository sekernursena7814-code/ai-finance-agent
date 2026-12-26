# AI Finance Agent — Çok Ajanlı Kişisel Finans Yönetim Platformu

**%100 Ücretsiz Eğitim ve Üretime Hazır Full-Stack Sürüm**

Doğal dilde yazdığınız gelir, gider, borç ve tasarruf hedeflerini 8 adımlı çok ajanlı iş akışıyla analiz eden, tüm finansal matematiği deterministik **Finance Engine** (`Decimal` / kuruş bazlı integer) ile hesaplayan, güvenlik odaklı modern web uygulaması.

---

## Hızlı Başlatma (Tek Tıkla — Sıfır Maliyet)

1. Proje klasöründeki **`BASLAT.bat`** dosyasına çift tıklayın.
2. Tarayıcınızda otomatik olarak `http://localhost:3000` açılacaktır.
3. **Ücretsiz Başla** ile yeni bir hesap oluşturun (kredi kartı, banka şifresi veya ücretli API anahtarı gerekmez).

### Manuel Başlatma
```powershell
# 1. Backend (FastAPI — Port 8000)
cd "services/ai-backend"
.\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000 --reload

# 2. Frontend (Next.js — Port 3000)
$env:PATH = "$env:LOCALAPPDATA\Programs\nodejs;$env:PATH"
cd "apps/web"
npm.cmd run dev
```

---

## Mimari ve Özellikler

- **Frontend (`apps/web`):** Next.js App Router, React 19, TypeScript (strict), Tailwind CSS v4, Recharts, Lucide Icons, Same-Origin `/api/v1/*` proxy.
- **Backend (`services/ai-backend`):** Python + FastAPI + Pydantic v2 + LangGraph uyumlu çok ajanlı orkestratör + SQLite WAL (sıfır maliyetli lokal veritabanı) + `fpdf2` Türkçe UTF-8 PDF üretici.
- **Supabase Hazır (`supabase/migrations/0001_initial_schema_and_rls.sql`):** Ücretsiz Supabase Free Tier'a geçmek istendiğinde tüm tablolar ve sıkı RLS politikaları hazırdır.
- **%100 Ücretsiz AI Motoru:**
  - Varsayılan `local_free`: Türkçe doğal dil gelir/gider/hedef ayrıştırma, kategorilendirme, deterministik Finance Engine, risk tespiti, tasarruf koçu, Critic denetimi ve yönetici özeti.
  - Opsiyonel ücretsiz sağlayıcılar: Yerel **Ollama** (`DEFAULT_LLM_PROVIDER=ollama`) veya **Google Gemini** (`GOOGLE_API_KEY`).

---

## Güvenlik ve KVKK Özellikleri

- **PBKDF2-HMAC-SHA256 (260.000 iterasyon)** şifre hashleme + **HttpOnly / SameSite=Lax JWT** oturum çerezi.
- **IDOR / Yatay Yetki Koruması:** Her işlem, bütçe, hedef, analiz ve PDF raporda sunucu tarafı `user_id` sahiplik kontrolü.
- **Güvenlik Başlıkları:** `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`.
- **Prompt Injection & PII Koruması:** Kullanıcı metinleri izole edilir; e-posta, IBAN, kart ve anahtarlar maskelenir.
- **CSV Formula Injection Koruması:** `=`, `+`, `-`, `@` ile başlayan zararlı CSV hücreleri önizlemede engellenir.
- **KVKK Hakları:** Ayarlar sayfasından tüm verileri JSON dışa aktarma ve hesabı/raporları kalıcı silme.

---

## Testleri Çalıştırma

```powershell
# Backend testleri (9/9 unit, multi-agent, güvenlik, IDOR, CSV, PDF)
cd "services/ai-backend"
$env:PYTEST_DISABLE_PLUGIN_AUTOLOAD="1"
.\.venv\Scripts\pytest.exe -v

# Frontend tip kontrolü ve production build
$env:PATH = "$env:LOCALAPPDATA\Programs\nodejs;$env:PATH"
cd "apps/web"
npm.cmd run typecheck
npm.cmd run build
```
