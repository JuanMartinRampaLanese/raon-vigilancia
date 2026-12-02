import { randomBytes } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import { politicaDeContenido } from "@/lib/seguridad/csp";
import { modoDemo } from "@/lib/demo/modo";
import { clienteAuth, type CambiosCookies } from "@/lib/produccion/auth";

export async function proxy(pedido: NextRequest) {
  const nonce = randomBytes(16).toString("base64");
  const politica = politicaDeContenido(
    nonce,
    process.env.NODE_ENV === "development",
  );
  const cambios: CambiosCookies = [];
  const cache = new Headers();
  if (
    !modoDemo() &&
    pedido.cookies
      .getAll()
      .some(({ name }) => /^sb-.+-auth-token(?:\.\d+)?$/.test(name))
  ) {
    const auth = clienteAuth({
      getAll: () => pedido.cookies.getAll(),
      setAll(nuevas, cabeceras) {
        for (const cookie of nuevas)
          pedido.cookies.set(cookie.name, cookie.value);
        cambios.push(...nuevas);
        for (const [nombre, valor] of Object.entries(cabeceras ?? {}))
          cache.set(nombre, valor);
      },
    });
    await auth.auth.getClaims();
  }
  const headers = new Headers(pedido.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", politica);
  const respuesta = NextResponse.next({ request: { headers } });
  for (const { name, value, options } of cambios)
    respuesta.cookies.set(name, value, options);
  cache.forEach((valor, nombre) => respuesta.headers.set(nombre, valor));
  respuesta.headers.set("Content-Security-Policy", politica);
  return respuesta;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
