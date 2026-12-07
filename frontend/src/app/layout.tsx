import type { Metadata } from "next";
import { Suspense } from "react";
import { ClerkProvider } from "@clerk/nextjs";
import {
  JetBrains_Mono,
  Noto_Sans_Bengali,
  Noto_Sans_Devanagari,
  Plus_Jakarta_Sans,
} from "next/font/google";
import { OfflineBanner } from "@/components/shared/OfflineBanner";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const notoBengali = Noto_Sans_Bengali({
  variable: "--font-noto-bengali",
  subsets: ["bengali"],
  weight: ["400", "500", "600", "700"],
});

const notoDevanagari = Noto_Sans_Devanagari({
  variable: "--font-noto-devanagari",
  subsets: ["devanagari"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "Karigar Khata — Two-Party Fine-Gold Ledger",
  description:
    "Voice-first, database-enforced append-only fine-gold ledger for jewellers and karigars.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${jetbrainsMono.variable} ${notoBengali.variable} ${notoDevanagari.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-[#FAF9F6] text-[#1C1917] font-sans">
        <Suspense
          fallback={
            <div className="min-h-screen flex items-center justify-center bg-[#FAF9F6] text-stone-600 text-sm">
              Loading Karigar Khata...
            </div>
          }
        >
          <ClerkProvider>
            <OfflineBanner />
            {children}
          </ClerkProvider>
        </Suspense>
      </body>
    </html>
  );
}
