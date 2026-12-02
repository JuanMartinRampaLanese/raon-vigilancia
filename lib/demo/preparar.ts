import type { DatosAlmacen } from "@/lib/almacen";
import { hoy, sumarDias } from "@/lib/fechas";
import { simularDatos } from "@/lib/simulacion";
import clientes from "@/test-data/clientes.json";
import base from "@/test-data/dominios/base.json";
import escenario from "@/test-data/escenarios/noviembre.json";
import type { CambiosDemo, DemoEstado, PasoDemo } from "./modelo";

function cambios<T extends { id: string }>(viejos: T[], nuevos: T[]) {
  const previos = new Map(
    viejos.map((valor) => [valor.id, JSON.stringify(valor)]),
  );
  return nuevos.filter(
    (valor) => previos.get(valor.id) !== JSON.stringify(valor),
  );
}

function calcularPaso(
  fecha: string,
  antes: DatosAlmacen,
  despues: DatosAlmacen,
  nuevosCorreos: string[],
  errores: number,
): PasoDemo {
  const delta: CambiosDemo = {
    dominios: cambios(antes.dominios, despues.dominios),
    revisiones: cambios(antes.revisiones, despues.revisiones),
    alertas: cambios(antes.alertas, despues.alertas),
    parecidos: cambios(antes.parecidos, despues.parecidos),
    envios: cambios(antes.envios, despues.envios),
  };
  const fechaParecidos = delta.dominios.find(
    (dominio) =>
      dominio.parecidosRevisadosEl &&
      dominio.parecidosRevisadosEl !==
        antes.dominios.find(({ id }) => id === dominio.id)
          ?.parecidosRevisadosEl,
  )?.parecidosRevisadosEl;
  const ultima = delta.revisiones.at(-1)?.fecha;
  return {
    fecha,
    cambios: delta,
    nuevosCorreos,
    corridas: {
      ...(ultima
        ? {
            revisar: {
              fecha: ultima,
              dominios: new Set(
                delta.revisiones.map(({ dominioId }) => dominioId),
              ).size,
              errores,
            },
          }
        : {}),
      ...(fechaParecidos
        ? { parecidos: { fecha: fechaParecidos, dominios: 1, errores: 0 } }
        : {}),
    },
  };
}

export async function prepararDemo(ahora: Date): Promise<DemoEstado> {
  const fecha = hoy(ahora);
  const corridas: DemoEstado["corridas"] = {};
  const { datos } = await simularDatos(escenario, clientes, base, {
    inicio: sumarDias(fecha, 1 - escenario.dias),
    omitirInforme: true,
    alDia(dia, antes, despues, correos, errores) {
      Object.assign(
        corridas,
        calcularPaso(
          dia,
          antes,
          despues,
          correos.map(({ clave }) => clave),
          errores.length,
        ).corridas,
      );
    },
  });
  const avances: PasoDemo[] = [];
  await simularDatos(escenario, clientes, base, {
    inicio: sumarDias(fecha, 1),
    semilla: datos,
    omitirInforme: true,
    alDia(dia, antes, despues, correos, errores) {
      avances.push(
        calcularPaso(
          dia,
          antes,
          despues,
          correos.map(({ clave }) => clave),
          errores.length,
        ),
      );
    },
  });
  return { fecha, paso: 0, datos, avances, resueltas: [], corridas };
}

let delDia: { fecha: string; demo: Promise<DemoEstado> } | undefined;
export function demoDelDia(ahora: Date) {
  const fecha = hoy(ahora);
  if (delDia?.fecha === fecha) return delDia.demo;
  const demo = prepararDemo(ahora).catch((error) => {
    if (delDia?.demo === demo) delDia = undefined;
    throw error;
  });
  delDia = { fecha, demo };
  return demo;
}
