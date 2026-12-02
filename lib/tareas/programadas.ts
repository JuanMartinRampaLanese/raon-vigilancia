import { randomUUID } from "node:crypto";
import type { TareaDemo } from "@/lib/demo/modelo";
import { dnsNode } from "@/lib/parecidos/dns-node";
import {
  dbServicio,
  historialDesde,
  serviciosProduccion,
} from "@/lib/produccion/servicios";
import { consultaChequeo, revisar } from "./revisar";
import { parecidos } from "./parecidos";
import { informeMensual } from "./informe-mensual";

type Resumen = { dominios: number; errores: number };

export async function registrarCorrida(
  tarea: TareaDemo,
  run: () => Promise<Resumen>,
  auditoria = dbServicio(),
  ahora = () => new Date(),
  origen: "programada" | "manual" = "programada",
) {
  const id = randomUUID();
  await auditoria.llamar("corridas", "POST", {
    id,
    tarea,
    origen,
    inicio: ahora().toISOString(),
  });
  let resumen: Resumen;
  try {
    resumen = await run();
  } catch {
    await auditoria.llamar(`corridas?id=eq.${id}`, "PATCH", {
      fin: ahora().toISOString(),
      dominios: 0,
      errores: 1,
    });
    return false;
  }
  await auditoria.llamar(`corridas?id=eq.${id}`, "PATCH", {
    ...resumen,
    fin: ahora().toISOString(),
  });
  return true;
}

export async function corridaProgramada(tarea: TareaDemo) {
  const vence = performance.now() + 25_000;
  const hasta = (margen: number) =>
    AbortSignal.timeout(
      Math.max(1, Math.floor(vence - performance.now() - margen)),
    );
  try {
    const ok = await registrarCorrida(tarea, async () => {
      // Cortamos la red antes de la persistencia para guardar resultados parciales.
      const signalBd = hasta(4_000);
      const signalRed = hasta(7_000);
      const ahora = new Date();
      const alcance =
        tarea === "informe" ? { desde: historialDesde(ahora) } : {};
      const servicios = serviciosProduccion(alcance, signalBd, signalRed);
      if (tarea === "revisar") {
        await dbServicio(signalBd).rpc("retener_revisiones", {
          p_ahora: ahora.toISOString(),
        });
        const resultado = await revisar({
          ...servicios,
          consultar: consultaChequeo(),
        });
        return {
          dominios: resultado.revisados.length,
          errores: resultado.fallos,
        };
      }
      if (tarea === "parecidos") {
        const resultado = await parecidos({ ...servicios, dns: dnsNode });
        return {
          dominios: resultado.dominioId ? 1 : 0,
          errores: resultado.fallos,
        };
      }
      const lote = new Set<string>();
      await informeMensual(servicios, (claves) =>
        claves.forEach((clave) => lote.add(clave)),
      );
      if (!lote.size) return { dominios: 0, errores: 0 };
      const datos = await servicios.almacenEnvios.leer();
      const envios = datos.envios.filter(({ clave }) => lote.has(clave));
      const clientes = new Set(envios.map(({ clienteId }) => clienteId));
      return {
        dominios: datos.dominios.filter(({ clienteId }) =>
          clientes.has(clienteId),
        ).length,
        errores: envios.filter(
          (envio) => envio.estado === "error" || envio.estado === "fallido",
        ).length,
      };
    });
    return new Response(null, { status: ok ? 204 : 500 });
  } catch {
    // Los detalles del proveedor pueden incluir datos de clientes.
    console.error("No se pudo registrar la corrida de vigilancia.", tarea);
    return new Response(null, { status: 500 });
  }
}
