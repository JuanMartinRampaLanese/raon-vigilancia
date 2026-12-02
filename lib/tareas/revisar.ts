import { randomUUID } from "node:crypto";
import type { DatosAlmacen } from "@/lib/almacen";
import {
  dominioExiste,
  obtenerDatos,
  RedNode,
  type Red,
} from "@/lib/chequeo/consultas";
import { normalizar } from "@/lib/chequeo/dominio";
import { armarInforme, ErrorInforme } from "@/lib/chequeo/informe";
import type { Informe } from "@/lib/chequeo/modelo";
import { hora, hoy } from "@/lib/fechas";
import type { AlertaNueva, Dominio } from "@/lib/modelo";
import { decidir } from "@/lib/vigilancia/decidir";
import { despachar, encolarAlertas, type Servicios } from "./envios";
import { plazo } from "./plazo";

export type ResultadoRevision =
  | { tipo: "informe"; informe: Informe }
  | { tipo: "no_se_pudo" | "inexistente" };

export type ConsultarDominio = (
  dominio: Dominio,
  ahora: Date,
  signal: AbortSignal,
) => Promise<ResultadoRevision>;

export function consultaChequeo(
  crearRed: () => Red = () => new RedNode(),
): ConsultarDominio {
  return async (dominio, ahora, signal) => {
    const entrada = normalizar(dominio.dominio);
    if (!entrada.ok) return { tipo: "no_se_pudo" };
    const inicio = performance.now();
    const signalDominio = AbortSignal.any([
      signal,
      AbortSignal.timeout(12_000),
    ]);
    const red = crearRed();
    const existe = await dominioExiste(
      entrada.valor.organizacional,
      red,
      signalDominio,
    );
    if (!existe.ok) return { tipo: "no_se_pudo" };
    if (!existe.valor) return { tipo: "inexistente" };
    const datos = await obtenerDatos(
      entrada.valor,
      {
        selector: dominio.selectorDkim,
        signal: signalDominio,
        tiempoMaximoMs: 12_000,
      },
      red,
    );
    try {
      return {
        tipo: "informe",
        informe: armarInforme(
          datos,
          entrada.valor,
          ahora,
          Math.round(performance.now() - inicio),
        ),
      };
    } catch (error) {
      if (error instanceof ErrorInforme) return { tipo: "no_se_pudo" };
      throw error;
    }
  };
}

function agregarAlerta(
  datos: DatosAlmacen,
  dominio: Dominio,
  alerta: AlertaNueva,
  revisionId?: string,
) {
  datos.alertas.push({
    ...alerta,
    revisionId,
    dominioId: dominio.id,
    id: randomUUID(),
  });
}

function aplicar(
  datos: DatosAlmacen,
  anterior: Dominio,
  resultado: ResultadoRevision,
  ahora: string,
) {
  const dominio = datos.dominios.find(({ id }) => id === anterior.id);
  if (
    !dominio?.activo ||
    dominio.ultimaRevisionEl !== anterior.ultimaRevisionEl
  )
    return;
  const previo = datos.intentosRevision[dominio.id];
  if (previo && previo.ultimaCorridaEl >= ahora) return;

  if (resultado.tipo !== "informe") {
    const inexistente = resultado.tipo === "inexistente";
    const fallos = inexistente ? 0 : (previo?.fallos ?? 0) + 1;
    if ((inexistente && !previo?.inexistente) || fallos === 3) {
      agregarAlerta(datos, dominio, {
        tipo: "cambio",
        estado: "confirmada",
        destino: "raon",
        creadaEl: ahora,
        mensaje: inexistente
          ? "El dominio dejó de aparecer en DNS."
          : "No pudimos revisar el dominio en tres corridas seguidas.",
      });
    }
    datos.intentosRevision[dominio.id] = {
      fallos,
      inexistente,
      ultimaCorridaEl: ahora,
    };
    return;
  }

  delete datos.intentosRevision[dominio.id];
  const informe = resultado.informe;
  const id = `${dominio.id}:${ahora}`;
  const pendientes = datos.alertas.filter(
    (alerta) =>
      alerta.dominioId === dominio.id && alerta.estado === "pendiente",
  );
  const decision = decidir({
    dominio,
    referencia: dominio.referencia ?? null,
    actual: informe,
    pendientes,
    ahora,
  });
  datos.revisiones.push({
    id,
    dominioId: dominio.id,
    fecha: ahora,
    informe,
    general: informe.general,
  });
  for (const alerta of decision.alertasNuevas)
    agregarAlerta(datos, dominio, alerta, id);
  for (const pendiente of pendientes) {
    if (decision.confirmar.includes(pendiente.id)) {
      pendiente.estado = "confirmada";
      pendiente.revisionId = id;
    } else if (decision.descartar.includes(pendiente.id)) {
      pendiente.estado = "descartada";
    }
  }
  dominio.referencia = decision.nuevaReferencia;
  dominio.confirmarPendiente = decision.confirmarPendiente;
  dominio.ultimaRevisionEl = ahora;
}

export async function revisar(
  servicios: Servicios & {
    consultar: ConsultarDominio;
    maxDominios?: number;
    dominioId?: string;
  },
) {
  const ahora = servicios.reloj.ahora();
  const fecha = ahora.toISOString();
  const limite = plazo(servicios.reloj, 25_000, servicios.signal);
  const errores: string[] = [];
  try {
    const { clientes, dominios, intentosRevision } =
      await servicios.almacen.leer();
    const activos = new Set(
      clientes.filter(({ activo }) => activo).map(({ id }) => id),
    );
    const elegibles = dominios
      .filter((dominio) => {
        if (!dominio.activo || !activos.has(dominio.clienteId)) return false;
        if (servicios.dominioId && dominio.id !== servicios.dominioId)
          return false;
        if (intentosRevision[dominio.id]?.ultimaCorridaEl === fecha)
          return false;
        const ultima = dominio.ultimaRevisionEl;
        if (dominio.confirmarPendiente && ultima)
          return +ahora - Date.parse(ultima) >= 30 * 60_000;
        return (
          Boolean(servicios.dominioId) ||
          (hora(ahora) >= "06:00" && (!ultima || hoy(ultima) < hoy(ahora)))
        );
      })
      .sort((a, b) => {
        const primera = a.ultimaRevisionEl ?? "";
        const segunda = b.ultimaRevisionEl ?? "";
        return primera < segunda ? -1 : primera > segunda ? 1 : 0;
      })
      .slice(0, Math.min(6, Math.max(1, servicios.maxDominios ?? 4)));

    const resultados = await Promise.all(
      elegibles.map(async (dominio) => {
        try {
          return await limite.correr((signal) =>
            servicios.consultar(dominio, ahora, signal),
          );
        } catch {
          errores.push(dominio.id);
        }
      }),
    );
    const revisados = await servicios.almacen.actualizar((datos) => {
      const completados: string[] = [];
      for (const [indice, dominio] of elegibles.entries()) {
        const resultado = resultados[indice];
        if (!resultado) continue;
        aplicar(datos, dominio, resultado, fecha);
        if (
          resultado.tipo === "informe" &&
          datos.revisiones.some(({ id }) => id === `${dominio.id}:${fecha}`)
        )
          completados.push(dominio.id);
      }
      return completados;
    });
    await encolarAlertas(servicios);
    await limite.correr((signal) => despachar(servicios, signal));
    const fallos = resultados.filter(
      (resultado) => !resultado || resultado.tipo === "no_se_pudo",
    ).length;
    return { revisados, errores, fallos };
  } finally {
    limite.terminar();
  }
}
