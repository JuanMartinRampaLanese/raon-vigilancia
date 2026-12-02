import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Vigilancia RAON",
  robots: { index: false, follow: false },
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="es-UY">
      <body className="bg-background text-foreground font-sans">
        {children}
      </body>
    </html>
  );
}
