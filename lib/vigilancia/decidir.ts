import { compararInformes } from "@/lib/chequeo/informe/comparar-informes";
import type { IdControl, Informe } from "@/lib/chequeo/modelo";
import type { Alerta, AlertaNueva, Dominio } from "@/lib/modelo";
import { fusionarReferencia } from "./referencia";

const web = new Set<IdControl>([
  "https",
  "certificado",
  "encabezados",
  "servidor",
]);

export function decidir({
  dominio,
  referencia,
  actual,
  pendientes,
  ahora,
}: {
  dominio: Dominio;
  referencia: Informe | null;
  actual: Informe;
  pendientes: Alerta[];
  ahora: string;
}) {
  const alertasNuevas: AlertaNueva[] = [];
  const confirmar: string[] = [];
  const descartar: string[] = [];
  const conservar = new Set<IdControl>();
  const agregar = (alerta: Omit<AlertaNueva, "creadaEl">) =>
    alertasNuevas.push({ ...alerta, creadaEl: ahora });

  if (!referencia) {
    agregar({
      tipo: "bienvenida",
      mensaje: `Empezamos a vigilar ${dominio.dominio}`,
      estado: "confirmada",
      destino: "cliente",
    });
    return {
      nuevaReferencia: actual,
      alertasNuevas,
      confirmar,
      descartar,
      confirmarPendiente: false,
    };
  }

  const cambioWeb = Boolean(referencia.web.host) !== Boolean(actual.web.host);
  const hallazgos = new Map(
    actual.hallazgos.map((control) => [control.id, control]),
  );
  const ordenInforme = [
    ...new Set(
      [...actual.hallazgos, ...referencia.hallazgos].map(({ id }) => id),
    ),
  ];
  const cambios = compararInformes(referencia, actual).sort(
    (a, b) => ordenInforme.indexOf(a.id) - ordenInforme.indexOf(b.id),
  );

  if (cambioWeb) {
    agregar({
      tipo: "cambio",
      mensaje: actual.web.host
        ? "El dominio empezó a tener web."
        : "La web del dominio dejó de aparecer.",
      estado: "confirmada",
      destino: "raon",
    });
  }

  for (const { id, tipo, antes, despues, mensaje } of cambios) {
    const incorporadoOAusente = !antes || !despues;
    // El motor omite estos controles si no pudo establecer HTTPS.
    if (
      web.has(id) &&
      incorporadoOAusente &&
      (cambioWeb || id === "certificado" || id === "encabezados")
    )
      continue;
    const hallazgo = hallazgos.get(id);
    const datos = {
      control: id,
      antes: antes ?? undefined,
      despues: despues ?? undefined,
      mensaje:
        hallazgo && tipo !== "cambio"
          ? `${hallazgo.titulo}: ${hallazgo.resumen}`
          : mensaje,
    };
    if (tipo === "empeoro") {
      const repetida = pendientes.find(
        (alerta) =>
          alerta.control === id && alerta.despues?.codigo === despues?.codigo,
      );
      if (repetida) confirmar.push(repetida.id);
      else {
        conservar.add(id);
        agregar({ ...datos, tipo, estado: "pendiente", destino: "cliente" });
      }
    } else if (
      tipo === "mejoro" ||
      (id === "certificado" &&
        antes &&
        despues &&
        antes.codigo === despues.codigo)
    ) {
      agregar({
        ...datos,
        tipo: tipo === "mejoro" ? "mejoro" : "renovado",
        estado: "registrada",
        destino: "informe",
      });
    } else {
      agregar({
        ...datos,
        tipo: "cambio",
        estado: "confirmada",
        destino: "raon",
      });
    }
  }

  for (const pendiente of pendientes) {
    if (!confirmar.includes(pendiente.id)) descartar.push(pendiente.id);
  }

  return {
    nuevaReferencia: fusionarReferencia(referencia, actual, conservar),
    alertasNuevas,
    confirmar,
    descartar,
    confirmarPendiente: conservar.size > 0,
  };
}
