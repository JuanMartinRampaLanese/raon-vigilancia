import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { modoDemo } from "@/lib/demo/modo";
import { authServidor, tokenAdmin } from "@/lib/produccion/sesion";
import { urlAplicacion } from "@/lib/produccion/configuracion";

export async function GET(pedido: NextRequest) {
  if (modoDemo())
    return NextResponse.redirect(new URL("/panel", pedido.url), 303);
  const origen = urlAplicacion();
  const token = z
    .string()
    .min(12)
    .max(512)
    .regex(/^[a-zA-Z0-9_-]+$/)
    .safeParse(pedido.nextUrl.searchParams.get("token_hash"));
  if (token.success) {
    const auth = await authServidor();
    const resultado = await auth.auth.verifyOtp({
      token_hash: token.data,
      type: "email",
    });
    if (!resultado.error && (await tokenAdmin(auth))) {
      return NextResponse.redirect(new URL("/panel", origen), 303);
    }
    if (!resultado.error) await auth.auth.signOut({ scope: "local" });
  }
  return NextResponse.redirect(new URL("/entrar?estado=invalido", origen), 303);
}
