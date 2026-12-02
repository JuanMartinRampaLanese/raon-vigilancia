import type { RespuestaWeb, Resultado } from "@/lib/chequeo/modelo";

import type { Red } from "./red";
import { resolverDestino, validarUrlSalida } from "./ssrf";

const ESTADOS_REDIRECCION = new Set([301, 302, 303, 307, 308]);

export async function pedirConRedirecciones(
  red: Red,
  inicial: URL,
  signal?: AbortSignal,
): Promise<Resultado<RespuestaWeb>> {
  const redirecciones: string[] = [];
  let actual = inicial;

  for (let intento = 0; intento <= 3; intento += 1) {
    try {
      validarUrlSalida(actual);
    } catch {
      return { ok: false, motivo: "error" };
    }
    const destino = await resolverDestino(red, actual.hostname, signal);
    if (!destino.ok) return destino;
    const respuesta = await red.solicitar(actual, destino.valor, signal);
    if (!respuesta.ok) return respuesta;
    const { estado, encabezados, location } = respuesta.valor;
    if (!ESTADOS_REDIRECCION.has(estado) || !location) {
      return {
        ok: true,
        valor: {
          url: inicial.toString(),
          estado,
          redirecciones,
          urlFinal: actual.toString(),
          encabezados,
        },
      };
    }
    if (intento === 3) return { ok: false, motivo: "error" };
    try {
      actual = new URL(location, actual);
      validarUrlSalida(actual);
      redirecciones.push(actual.toString());
    } catch {
      return { ok: false, motivo: "error" };
    }
  }
  return { ok: false, motivo: "error" };
}
