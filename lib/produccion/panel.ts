import { redirect } from "next/navigation";
import type { DemoEstado } from "@/lib/demo/modelo";
import { almacenSupabase } from "@/lib/almacen/supabase";
import { hoy } from "@/lib/fechas";
import { configCorreoProduccion } from "./configuracion";
import { dbUsuario, historialDesde, ultimasCorridas } from "./servicios";
import { sesionAdmin } from "./sesion";

export async function datosPanel(cliente?: string) {
  const token = await sesionAdmin();
  if (!token) redirect("/entrar");
  const ahora = new Date();
  const db = dbUsuario(token);
  const alcance = cliente ? { cliente, desde: historialDesde(ahora) } : {};
  const [datos, corridas] = await Promise.all([
    almacenSupabase(db.rpc, alcance).leer(),
    cliente ? Promise.resolve({}) : ultimasCorridas(db),
  ]);
  const inicial: DemoEstado = {
    versionEscenario: 2,
    fecha: hoy(ahora),
    paso: 0,
    avances: [],
    datos,
    corridas,
    resueltas: datos.alertas
      .filter(({ resuelta }) => resuelta)
      .map(({ id }) => id),
  };
  return { inicial, configuracion: configCorreoProduccion() };
}
