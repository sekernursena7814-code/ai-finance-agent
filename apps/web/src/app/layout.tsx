import type { Metadata } from "next";
import "./globals.css";
import { AuthProvider } from "@/lib/auth-context";

export const metadata: Metadata = {
  title: "AI Finance Agent — Çok Ajanlı Kişisel Finans Platformu",
  description:
    "Doğal dilde gelir ve giderlerinizi analiz eden, deterministik finans motoru ve çok ajanlı yapay zekâ ile güvenli bütçe yönetimi sunan ücretsiz eğitim platformu.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr">
      <body className="min-h-screen antialiased">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
