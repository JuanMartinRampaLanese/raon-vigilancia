"use server";

import { z } from "zod";
import { normalizar } from "@/lib/chequeo/dominio";
import { modoDemo } from "@/lib/demo/modo";

export async function normalizarDominios(entrada: unknown) {
  const datos = z
    .array(z.string().trim().min(1).max(320))
    .min(1)
    .max(20)
    .safeParse(entrada);
  if (!modoDemo() || !datos.success)
    return { error: "Ingresá entre uno y veinte dominios válidos." };
  const dominios: string[] = [];
  for (const dominio of datos.data) {
    // El sufijo reservado del escenario sigue las mismas reglas de etiquetas del motor.
    let resultado = normalizar(dominio);
    let ejemplo = "";
    if (!resultado.ok && resultado.error.codigo === "no_publico") {
      try {
        const host = new URL(
          dominio.includes("://") ? dominio : "http://" + dominio,
        ).hostname;
        if (/\.example\.?$/iu.test(host)) {
          ejemplo = host.replace(/\.example\.?$/iu, ".uy");
          resultado = normalizar(ejemplo);
        }
      } catch {
        // Se conserva el error de normalización del motor.
      }
    }
    if (!resultado.ok) return { error: resultado.error.mensaje };
    const host = ejemplo
      ? resultado.valor.dominio.replace(/\.uy$/u, ".example")
      : resultado.valor.dominio;
    if (dominios.includes(host))
      return { error: "Ingresá cada dominio una sola vez." };
    dominios.push(host);
  }
  return { dominios };
}
