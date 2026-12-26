import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Bot,
  Calculator,
  CheckCircle2,
  FileText,
  Lock,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { DisclaimerBanner } from "@/components/DisclaimerBanner";

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5 font-bold text-slate-900">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white">
              <Sparkles className="h-5 w-5 text-blue-400" />
            </div>
            <span className="text-lg tracking-tight">AI Finance Agent</span>
          </Link>
          <nav className="hidden items-center gap-6 text-sm font-medium text-slate-600 md:flex">
            <a href="#nasil-calisir" className="hover:text-slate-900">Nasıl Çalışır?</a>
            <a href="#ozellikler" className="hover:text-slate-900">Özellikler</a>
            <a href="#guvenlik" className="hover:text-slate-900">Güvenlik & Gizlilik</a>
            <a href="#sss" className="hover:text-slate-900">SSS</a>
          </nav>
          <div className="flex items-center gap-2.5">
            <Link
              href="/login"
              className="rounded-lg px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              Giriş Yap
            </Link>
            <Link
              href="/register"
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
            >
              Ücretsiz Başla
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="bg-gradient-to-b from-slate-900 via-slate-900 to-slate-800 px-4 py-16 text-white sm:py-24">
        <div className="mx-auto max-w-5xl text-center">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-blue-400/30 bg-blue-500/15 px-3.5 py-1 text-xs font-medium text-blue-200">
            <ShieldCheck className="h-3.5 w-3.5" />
            %100 Ücretsiz Eğitim Sürümü • Banka Şifresi Gerektirmez • Çok Ajanlı Mimari
          </div>
          <h1 className="mx-auto max-w-3xl text-3xl font-extrabold tracking-tight sm:text-5xl">
            Harcamalarınızı Doğal Dilde Yazın,{" "}
            <span className="text-blue-400">Çok Ajanlı Yapay Zekâ</span> Sizin İçin Analiz Etsin
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-base text-slate-300 sm:text-lg">
            Sıradan bir chatbot değil. Extraction, Categorization, Deterministik Finance Engine, Risk,
            Savings Coach ve Critic ajanlarıyla gelir-gider dengenizi kuruş hassasiyetinde hesaplayın,
            tasarruf planı ve Türkçe PDF rapor alın.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
            <Link
              href="/register"
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-6 py-3.5 text-sm font-semibold text-white shadow-lg shadow-blue-600/25 hover:bg-blue-500"
            >
              Hemen Ücretsiz Hesap Oluştur
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/login"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-600 bg-slate-800/80 px-6 py-3.5 text-sm font-semibold text-slate-100 hover:bg-slate-700"
            >
              Mevcut Hesabımla Giriş Yap
            </Link>
          </div>
        </div>
      </section>

      {/* How it Works */}
      <section id="nasil-calisir" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="text-center">
          <h2 className="text-2xl font-bold text-slate-900 sm:text-3xl">3 Adımda Akıllı Finans Analizi</h2>
          <p className="mt-2 text-sm text-slate-600">
            Karmaşık Excel tablolarına gerek yok; günlük konuşma dilinizle yazın, sistem gerisini halletsin.
          </p>
        </div>
        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {[
            {
              step: "01",
              title: "Metninizi Yazın veya CSV Yükleyin",
              desc: "“Maaşım 52.000 TL, kira 15.000 TL, market 6.500 TL…” şeklinde yazın ya da tek tıkla örnek senaryo seçin.",
              icon: Bot,
            },
            {
              step: "02",
              title: "8 Ajanlı Kontrollü Analiz",
              desc: "Ajanlar işlemleri ayıklar, kategorize eder; Finance Engine tüm toplamları Decimal hassasiyetle hesaplar; Critic denetler.",
              icon: Calculator,
            },
            {
              step: "03",
              title: "Grafikler, Öneriler ve PDF Rapor",
              desc: "Onayınızla işlemleriniz kaydedilir, bütçe ve tasarruf hedefleriniz güncellenir, Türkçe PDF raporunuz hazırlanır.",
              icon: FileText,
            },
          ].map((item) => (
            <div key={item.step} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex items-center justify-between">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                  <item.icon className="h-5 w-5" />
                </div>
                <span className="text-xs font-bold tracking-widest text-slate-400">ADIM {item.step}</span>
              </div>
              <h3 className="mt-4 text-lg font-semibold text-slate-900">{item.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Features */}
      <section id="ozellikler" className="border-y border-slate-200 bg-white px-4 py-16 sm:px-6">
        <div className="mx-auto max-w-6xl">
          <h2 className="text-center text-2xl font-bold text-slate-900 sm:text-3xl">Öne Çıkan Özellikler</h2>
          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[
              ["Deterministik Finans Motoru", "Matematik asla yapay zekâya bırakılmaz; tüm oranlar ve toplamlar kuruş (minor unit) bazında hesaplanır."],
              ["Kanıta Dayalı Risk Tespiti", "Negatif nakit akışı, yüksek borç yükü, mükerrer kayıt ve yaklaşık tutarlar kanıtıyla raporlanır."],
              ["Yargılamayan Tasarruf Koçu", "Sağlık ve konut gibi zorunlu giderlere saygılı, ölçülebilir ve hedef odaklı öneriler sunar."],
              ["İnteraktif Dashboard & Grafikler", "Gelir-gider zaman serisi, kategori dağılımı, bütçe kullanımı ve tasarruf hedefi takibi."],
              ["Güvenli CSV İçe Aktarma", "Önizleme, formül enjeksiyonu (CSV injection) koruması ve mükerrer kayıt engelleme."],
              ["Türkçe PDF Raporlama", "Doğrulanmış sayılarla oluşturulan, yalnızca hesap sahibinin indirebildiği Türkçe PDF raporlar."],
            ].map(([title, desc]) => (
              <div key={title} className="rounded-xl border border-slate-200 bg-slate-50/70 p-5">
                <div className="flex items-center gap-2 font-semibold text-slate-900">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  <span>{title}</span>
                </div>
                <p className="mt-2 text-sm text-slate-600">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Security & Privacy */}
      <section id="guvenlik" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="rounded-2xl border border-slate-200 bg-slate-900 p-8 text-white sm:p-10">
          <div className="flex items-center gap-3">
            <Lock className="h-6 w-6 text-emerald-400" />
            <h2 className="text-2xl font-bold">Güvenlik, İzolasyon ve KVKK İlkeleri</h2>
          </div>
          <div className="mt-6 grid gap-4 text-sm text-slate-300 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl bg-slate-800/80 p-4">
              <p className="font-semibold text-white">HttpOnly Oturum & İzolasyon</p>
              <p className="mt-1">Her kullanıcı yalnızca kendi verilerine erişebilir; sunucu tarafı JWT ve RLS koruması uygulanır.</p>
            </div>
            <div className="rounded-xl bg-slate-800/80 p-4">
              <p className="font-semibold text-white">Prompt Injection Koruması</p>
              <p className="mt-1">Kullanıcı metinleri güvenilmeyen veri olarak izole edilir; gizli anahtar sızıntısı engellenir.</p>
            </div>
            <div className="rounded-xl bg-slate-800/80 p-4">
              <p className="font-semibold text-white">Sıfır Banka Erişimi</p>
              <p className="mt-1">Kart numarası, IBAN veya banka şifresi istenmez; hiçbir dış ödeme veya transfer yapılmaz.</p>
            </div>
            <div className="rounded-xl bg-slate-800/80 p-4">
              <p className="font-semibold text-white">Veri Dışa Aktarma & Silme</p>
              <p className="mt-1">Ayarlar sayfasından tüm verilerinizi tek tıkla JSON indirebilir veya hesabınızı kalıcı silebilirsiniz.</p>
            </div>
          </div>
        </div>

        {/* FAQ */}
        <div id="sss" className="mt-14">
          <h2 className="text-center text-2xl font-bold text-slate-900">Sıkça Sorulan Sorular</h2>
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="font-semibold text-slate-900">Bu uygulama ücretli mi?</h3>
              <p className="mt-1.5 text-sm text-slate-600">
                Hayır. Eğitim amaçlı %100 ücretsiz yerel analiz motoruyla kutudan çıktığı gibi çalışır;
                isteğe bağlı olarak ücretsiz Ollama veya Google AI Studio anahtarı da bağlanabilir.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="font-semibold text-slate-900">Yatırım veya kredi tavsiyesi veriyor mu?</h3>
              <p className="mt-1.5 text-sm text-slate-600">
                Hayır. Yalnızca kendi girdiğiniz gelir ve gider verilerine dayanarak bütçe farkındalığı
                ve ölçülebilir tasarruf planlaması sunar.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-10">
          <DisclaimerBanner />
        </div>
      </section>

      <footer className="border-t border-slate-200 bg-white py-6 text-center text-xs text-slate-500">
        AI Finance Agent © 2026 — Çok Ajanlı Kişisel Finans Farkındalık Platformu (Ücretsiz Eğitim Sürümü)
      </footer>
    </div>
  );
}
