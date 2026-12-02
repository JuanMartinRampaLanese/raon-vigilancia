import clientes from "@/test-data/clientes.json";
import base from "@/test-data/dominios/base.json";
import escenario from "@/test-data/escenarios/noviembre.json";
import { simularDatos } from "@/lib/simulacion";
import { fechaCorta, hoy, sumarDias } from "@/lib/fechas";
import { lineaDeTiempo, ultimaRevision } from "./vistas";

export async function obtenerPortada(ahora: Date) {
  const fecha = hoy(ahora);
  const { datos } = await simularDatos(escenario, clientes, base, {
    inicio: sumarDias(fecha, 1 - escenario.dias),
    omitirInforme: true,
  });
  const dominio = datos.dominios[0];
  return {
    dias: lineaDeTiempo(datos.revisiones, datos.alertas, dominio.id, fecha),
    dominio: dominio.dominio,
    estado:
      ultimaRevision(datos.revisiones, dominio.id)?.general ??
      ("sin_datos" as const),
    fecha: fechaCorta(fecha),
  };
}
