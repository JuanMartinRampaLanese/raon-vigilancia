import type { DatosAlmacen } from "@/lib/almacen";
import type { Estado } from "@/lib/chequeo/modelo";
import { hoy, sumarDias } from "@/lib/fechas";
import type { Alerta, Revision } from "@/lib/modelo";

export const tiposAlerta = {
  empeoro: "Empeoró",
  cambio: "Cambió",
  mejoro: "Mejoró",
  renovado: "Renovado",
  parecido_nuevo: "Parecido nuevo",
  bienvenida: "Bienvenida",
} satisfies Record<Alerta["tipo"], string>;
export const destinosAlerta = {
  cliente: "Cliente",
  raon: "RAON",
  informe: "Informe mensual",
} satisfies Record<Alerta["destino"], string>;
export const estadosAlerta = {
  pendiente: "Pendiente",
  confirmada: "Confirmada",
  descartada: "Descartada",
  enviada: "Enviada",
  registrada: "Registrada",
} satisfies Record<Alerta["estado"], string>;

export function ultimaRevision(revisiones: Revision[], dominioId: string) {
  return revisiones.reduce<Revision | undefined>(
    (ultima, revision) =>
      revision.dominioId === dominioId &&
      (!ultima || revision.fecha >= ultima.fecha)
        ? revision
        : ultima,
    undefined,
  );
}
export function lineaDeTiempo(
  revisiones: Revision[],
  alertas: Alerta[],
  dominioId: string,
  fecha: string,
) {
  const dias = new Map<string, Revision>();
  for (const revision of revisiones) {
    if (revision.dominioId !== dominioId) continue;
    const dia = hoy(revision.fecha);
    const previa = dias.get(dia);
    if (!previa || revision.fecha > previa.fecha) dias.set(dia, revision);
  }
  const marcas = new Map<string, string[]>();
  for (const alerta of alertas) {
    if (alerta.dominioId !== dominioId || alerta.tipo === "bienvenida")
      continue;
    const dia = hoy(alerta.creadaEl);
    const lista = marcas.get(dia) ?? [];
    lista.push(alerta.mensaje);
    marcas.set(dia, lista);
  }
  return Array.from({ length: 30 }, (_, indice) => {
    const dia = sumarDias(fecha, indice - 29);
    return {
      dia,
      estado: dias.get(dia)?.general ?? ("sin_datos" as Estado),
      alertas: marcas.get(dia) ?? [],
    };
  });
}

export interface FiltrosAlerta {
  tipo: string;
  destino: string;
  estado: string;
  cliente: string;
}
export function filtrarAlertas(
  datos: DatosAlmacen,
  filtros: FiltrosAlerta,
  resueltas: readonly string[],
) {
  const dominios = new Map(
    datos.dominios.map((dominio) => [dominio.id, dominio.clienteId]),
  );
  const resueltasSet = new Set(resueltas);
  return datos.alertas
    .filter(
      (alerta) =>
        (!filtros.tipo || filtros.tipo === alerta.tipo) &&
        (!filtros.destino || filtros.destino === alerta.destino) &&
        (!filtros.estado ||
          filtros.estado ===
            (resueltasSet.has(alerta.id) ? "resuelta" : alerta.estado)) &&
        (!filtros.cliente ||
          filtros.cliente === dominios.get(alerta.dominioId)),
    )
    .toSorted((a, b) =>
      a.creadaEl === b.creadaEl ? 0 : a.creadaEl > b.creadaEl ? -1 : 1,
    );
}

export function avisoRaonPendiente(
  alerta: Alerta,
  resueltas: readonly string[],
) {
  return (
    alerta.destino === "raon" &&
    !resueltas.includes(alerta.id) &&
    alerta.tipo !== "bienvenida" &&
    (alerta.estado === "pendiente" ||
      alerta.estado === "confirmada" ||
      alerta.estado === "enviada")
  );
}
