import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "BlindSpot — Live Feynman Stress-Test Whiteboard | Sarvam AI",
  description:
    "Explain any concept or uploaded PDF out loud in Hinglish or English while Sarvam Voice Agents draw your mental model live, break it when you hand-wave a flaw, and verify your fix with Sarvam Prism.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} dark h-full antialiased`}
    >
      <body className="min-h-full bg-[#090B0F] text-[#F3F4F6] font-sans selection:bg-amber-500/30 selection:text-amber-100">
        {children}
      </body>
    </html>
  );
}
