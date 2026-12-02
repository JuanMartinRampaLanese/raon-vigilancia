import type { Metadata } from "next";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Vigilancia RAON", template: "%s · Vigilancia RAON" },
  description: "Vigilancia diaria de dominio y correo.",
  robots: { index: false, follow: false },
  other: { "page-type": "software", "site-kind": "software" },
};

export default async function Layout({ children }: { children: ReactNode }) {
  // El HTML se genera por pedido para que Next incorpore el nonce de la CSP.
  await headers();
  return (
    <html lang="es-UY" data-type="software">
      <body>
        <a className="saltar" href="#contenido">
          Ir al contenido
        </a>
        {children}
      </body>
    </html>
  );
}
