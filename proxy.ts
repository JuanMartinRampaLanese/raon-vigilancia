import { randomBytes } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import { politicaDeContenido } from "@/lib/seguridad/csp";

export function proxy(pedido: NextRequest) {
  const nonce = randomBytes(16).toString("base64");
  const politica = politicaDeContenido(
    nonce,
    process.env.NODE_ENV === "development",
  );
  const headers = new Headers(pedido.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", politica);
  const respuesta = NextResponse.next({ request: { headers } });
  respuesta.headers.set("Content-Security-Policy", politica);
  return respuesta;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
