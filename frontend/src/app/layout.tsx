import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { posterFontVariables } from "./fonts";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "CineAI Studio",
  description: "OTT & cinema release desk and Instagram post studio",
};

import { SidebarLayout } from "@/components/layout/sidebar-layout";

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // suppressHydrationWarning: browser extensions (Grammarly, Word / Testim, dark-mode add-ons…) add attributes to
    // <html> / <body> before React starts — harmless, but React would show a red "hydration" error for it.
    // Only these two tags are affected; mismatches inside the app are still reported.
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${posterFontVariables} h-full antialiased dark`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col" suppressHydrationWarning>
        <SidebarLayout>
          {children}
        </SidebarLayout>
      </body>
    </html>
  );
}
