import { z } from "zod";
import { datosAlmacenSchema } from "@/lib/demo/validacion";
import type { Almacen, DatosAlmacen } from ".";
import type { Rpc } from "./transporte";

const vista = z.object({
  version: z.string().regex(/^\d+$/),
  datos: datosAlmacenSchema,
});
const tablas = [
  "clientes",
  "dominios",
  "revisiones",
  "alertas",
  "parecidos",
  "envios",
] as const;

function filas(datos: DatosAlmacen, tabla: (typeof tablas)[number]) {
  if (tabla !== "dominios") return datos[tabla];
  return datos.dominios.map((dominio) => ({
    ...dominio,
    intentoRevision: datos.intentosRevision[dominio.id],
    progresoParecidos: datos.progresoParecidos[dominio.id],
  }));
}

function delta(antes: DatosAlmacen, despues: DatosAlmacen) {
  return Object.fromEntries(
    tablas.flatMap((tabla) => {
      const previos = new Map(
        filas(antes, tabla).map((fila) => [fila.id, JSON.stringify(fila)]),
      );
      const guardar = filas(despues, tabla).filter((fila) => {
        const previo = previos.get(fila.id);
        previos.delete(fila.id);
        return previo !== JSON.stringify(fila);
      });
      const borrar = [...previos.keys()];
      return guardar.length || borrar.length
        ? [[tabla, { guardar, borrar }]]
        : [];
    }),
  );
}

export function almacenSupabase(
  rpc: Rpc,
  alcance: { desde?: string; cliente?: string } = {},
): Almacen {
  async function leerVista() {
    return vista.parse(
      await rpc("leer_vigilancia", {
        p_desde: alcance.desde ?? null,
        p_cliente: alcance.cliente ?? null,
      }),
    );
  }

  return {
    async leer() {
      return (await leerVista()).datos;
    },
    async actualizar(cambio) {
      for (let intento = 0; intento < 5; intento++) {
        const { version, datos } = await leerVista();
        const borrador = structuredClone(datos);
        const resultado = cambio(borrador);
        const cambios = delta(datos, borrador);
        // Aun sin cambios se valida la versión. El resultado decidió si se toma un envío.
        if (
          z.boolean().parse(
            await rpc("guardar_vigilancia", {
              p_version: version,
              p_cambios: cambios,
            }),
          )
        ) {
          return structuredClone(resultado);
        }
      }
      throw new Error("Otra corrida modificó los datos. Probá de nuevo.");
    },
  };
}
