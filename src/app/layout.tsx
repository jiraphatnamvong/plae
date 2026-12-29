import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TH ↔ EN Natural Translator",
  description: "Minimal Step-1 API ping UI for Thai ↔ English translation.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
