import { z } from "zod";
import { almacenSupabase } from "@/lib/almacen/supabase";
import { transporteSupabase } from "@/lib/almacen/transporte";
import { canalResend } from "@/lib/envio/resend";
import { hoy, sumarDias } from "@/lib/fechas";
import { relojSistema } from "@/lib/tareas/plazo";
import {
  configCorreoProduccion,
  configSupabasePublica,
  claveDeServicio,
  claveResend,
} from "./configuracion";

export type Alcance = { desde?: string; cliente?: string };
export function historialDesde(ahora: Date, dias = 34) {
  // Es un límite inclusivo algo más amplio que los días mostrados por la interfaz.
  return sumarDias(hoy(ahora), -dias) + "T00:00:00.000Z";
}

export function dbServicio(signal?: AbortSignal) {
  const { url } = configSupabasePublica();
  return transporteSupabase({ url, clave: claveDeServicio(), signal });
}

export function dbUsuario(token: string) {
  return transporteSupabase({ ...configSupabasePublica(), token });
}

export function serviciosProduccion(
  alcance: Alcance = {},
  signalBd?: AbortSignal,
  signal = signalBd,
) {
  const db = dbServicio(signalBd);
  const { correo, maxDominios } = configCorreoProduccion();
  return {
    almacen: almacenSupabase(db.rpc, alcance),
    almacenEnvios: almacenSupabase(db.rpc, { cliente: alcance.cliente }),
    canal: canalResend(claveResend(), correo.emailPrueba),
    reloj: relojSistema,
    signal,
    correo,
    maxDominios,
  };
}

const corrida = z.object({
  tarea: z.enum(["revisar", "parecidos", "informe"]),
  inicio: z.iso.datetime({ offset: true }),
  fin: z.iso.datetime({ offset: true }).nullable(),
  dominios: z.number().int(),
  errores: z.number().int(),
});

export async function ultimasCorridas(db: ReturnType<typeof dbUsuario>) {
  const filas = await Promise.all(
    (["revisar", "parecidos", "informe"] as const).map(async (tarea) => {
      const datos = await db.llamar(
        `corridas?origen=eq.programada&tarea=eq.${tarea}&select=tarea,inicio,fin,dominios,errores&order=inicio.desc&limit=1`,
        "GET",
      );
      const ultima = z.array(corrida).parse(datos)[0];
      if (!ultima) return [];
      const { inicio, fin, dominios, errores } = ultima;
      return [
        [tarea, { fecha: fin ?? inicio, dominios, errores, enCurso: !fin }],
      ] as const;
    }),
  );
  return Object.fromEntries(filas.flat());
}
