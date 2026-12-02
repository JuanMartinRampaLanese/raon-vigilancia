"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { modoDemo } from "@/lib/demo/modo";
import { authServidor } from "@/lib/produccion/sesion";
import { dbServicio } from "@/lib/produccion/servicios";
import { urlAplicacion } from "@/lib/produccion/configuracion";

export async function pedirEnlace(formulario: FormData) {
  const email = z
    .string()
    .trim()
    .toLowerCase()
    .max(254)
    .pipe(z.email())
    .safeParse(formulario.get("email"));
  if (modoDemo()) redirect("/panel");
  if (!email.success) redirect("/entrar?estado=correo");
  try {
    const params = new URLSearchParams({
      email: "eq." + email.data,
      select: "email",
      limit: "1",
    });
    const datos = await dbServicio().llamar(`administradores?${params}`, "GET");
    if (z.array(z.object({ email: z.email() })).parse(datos).length) {
      const auth = await authServidor();
      await auth.auth.signInWithOtp({
        email: email.data,
        options: {
          emailRedirectTo: urlAplicacion() + "/auth/confirmar",
          shouldCreateUser: true,
        },
      });
    }
  } catch {
    // La respuesta no indica si el correo pertenece a un administrador.
  }
  redirect("/entrar?estado=enviado");
}

export async function salir() {
  if (!modoDemo()) {
    const auth = await authServidor();
    await auth.auth.signOut({ scope: "local" });
  }
  redirect("/entrar");
}
