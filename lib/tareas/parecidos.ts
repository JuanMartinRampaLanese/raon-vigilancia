import { randomUUID } from "node:crypto";
import type { DatosAlmacen } from "@/lib/almacen";
import type { Dominio } from "@/lib/modelo";
import {
  evaluarParecidos,
  type DnsParecidos,
  type Evaluacion,
} from "@/lib/parecidos/evaluar";
import { generarVariantes } from "@/lib/parecidos/generar";
import { despachar, encolarAlertas, type Servicios } from "./envios";
import { plazo } from "./plazo";

const SEMANA = 7 * 86_400_000;

function guardar(
  datos: DatosAlmacen,
  dominio: Dominio,
  resultado: Evaluacion,
  ahora: string,
) {
  if (resultado.estado === "sin_datos") return;
  const { candidato } = resultado;
  const id = `${dominio.id}:${candidato}`;
  const previo = datos.parecidos.find((parecido) => parecido.id === id);
  if (resultado.estado === "ausente") {
    if (previo?.estado === "activo") {
      previo.estado = "caido";
      previo.caidoEl = ahora;
    }
    return;
  }
  if (resultado.estado !== "activo") return;

  if (previo) {
    previo.ultimoVistoEl = ahora;
    previo.tieneMx = resultado.tieneMx;
    previo.tieneWeb = resultado.tieneWeb;
    previo.riesgo = resultado.riesgo;
    if (previo.estado === "caido") previo.estado = "activo";
    return;
  }

  const lineaBase = !dominio.parecidosRevisadosEl;
  datos.parecidos.push({
    ...resultado,
    id,
    dominioId: dominio.id,
    detectadoEl: ahora,
    ultimoVistoEl: ahora,
    lineaBase,
  });
  if (!lineaBase) {
    const explicacion = resultado.tieneMx
      ? " tiene registros de correo (MX)"
      : resultado.tieneWeb
        ? " tiene una dirección IP publicada"
        : " aparece registrado";
    datos.alertas.push({
      id: randomUUID(),
      dominioId: dominio.id,
      tipo: "parecido_nuevo",
      parecido: candidato,
      mensaje: `Detectamos un dominio parecido: ${candidato}${explicacion}.`,
      destino: resultado.riesgo === "bajo" ? "raon" : "cliente",
      estado: "confirmada",
      creadaEl: ahora,
    });
  }
}

export async function parecidos(
  servicios: Servicios & { dns: (signal: AbortSignal) => DnsParecidos },
) {
  const ahora = servicios.reloj.ahora();
  const fecha = ahora.toISOString();
  const limite = plazo(servicios.reloj, 25_000, servicios.signal);
  let fallos = 0;
  try {
    const { clientes, dominios, progresoParecidos } =
      await servicios.almacen.leer();
    const activos = new Set(
      clientes.filter(({ activo }) => activo).map(({ id }) => id),
    );
    const dominio = dominios
      .filter(
        (d) =>
          d.activo &&
          activos.has(d.clienteId) &&
          (!d.parecidosRevisadosEl ||
            +ahora - Date.parse(d.parecidosRevisadosEl) > SEMANA),
      )
      .sort((a, b) => {
        const avance =
          Number(Boolean(progresoParecidos[b.id]?.interrumpido)) -
          Number(Boolean(progresoParecidos[a.id]?.interrumpido));
        const primera =
          progresoParecidos[a.id]?.ultimaCorridaEl ??
          a.parecidosRevisadosEl ??
          "";
        const segunda =
          progresoParecidos[b.id]?.ultimaCorridaEl ??
          b.parecidosRevisadosEl ??
          "";
        return avance || (primera < segunda ? -1 : primera > segunda ? 1 : 0);
      })[0];
    if (dominio && !limite.signal.aborted) {
      const resueltos = new Set(progresoParecidos[dominio.id]?.resueltos);
      const todas = generarVariantes(dominio.dominio);
      const pendientes = todas.filter(
        ({ candidato }) => !resueltos.has(candidato),
      );
      const resultados: Evaluacion[] = [];
      await limite.correr((signal) =>
        evaluarParecidos(pendientes, servicios.dns(signal), {
          signal,
          alEvaluar: (resultado, indice) => {
            resultados[indice] = resultado;
          },
        }),
      );
      fallos =
        pendientes.length -
        resultados.filter(
          (resultado) => resultado && resultado.estado !== "sin_datos",
        ).length;
      await servicios.almacen.actualizar((datos) => {
        const actual = datos.dominios.find(({ id }) => id === dominio.id);
        if (
          !actual?.activo ||
          actual.parecidosRevisadosEl !== dominio.parecidosRevisadosEl
        )
          return;
        const avance = new Set(datos.progresoParecidos[dominio.id]?.resueltos);
        for (const resultado of resultados) {
          if (
            !resultado ||
            avance.has(resultado.candidato) ||
            resultado.estado === "sin_datos"
          )
            continue;
          guardar(datos, actual, resultado, fecha);
          avance.add(resultado.candidato);
        }
        if (avance.size === todas.length) {
          actual.parecidosRevisadosEl = fecha;
          delete datos.progresoParecidos[dominio.id];
        } else {
          datos.progresoParecidos[dominio.id] = {
            resueltos: [...avance],
            ultimaCorridaEl: fecha,
            interrumpido: limite.signal.aborted,
          };
        }
      });
    }
    await encolarAlertas(servicios);
    await limite.correr((signal) => despachar(servicios, signal));
    return { dominioId: dominio?.id, fallos };
  } finally {
    limite.terminar();
  }
}
