import {
  evaluarCertificado,
  evaluarDkim,
  evaluarDmarc,
  evaluarEncabezados,
  evaluarHttps,
  evaluarProveedor,
  evaluarServidor,
  evaluarSpf,
} from "@/lib/chequeo/evaluar";
import type {
  DatosCrudos,
  EntradaNormalizada,
  Estado,
  Hallazgo,
  IdControl,
  Informe,
} from "@/lib/chequeo/modelo";
import { getDomain } from "tldts";

export class ErrorInforme extends Error {
  readonly codigo = "no_se_pudo";

  constructor() {
    super("No pudimos revisar el dominio ahora. Probá en unos minutos.");
    this.name = "ErrorInforme";
  }
}

const ORDEN_PRIORIDADES: IdControl[] = [
  "dmarc",
  "spf",
  "certificado",
  "https",
  "servidor",
  "dkim",
  "encabezados",
];

function generalDe(hallazgos: Hallazgo[]): Informe["general"] {
  if (hallazgos.every((hallazgo) => hallazgo.estado === "sin_datos"))
    throw new ErrorInforme();
  if (hallazgos.some((hallazgo) => hallazgo.estado === "riesgo"))
    return "riesgo";
  if (hallazgos.some((hallazgo) => hallazgo.estado === "revisar"))
    return "revisar";
  return "bien";
}

function prioridadesDe(hallazgos: Hallazgo[]): IdControl[] {
  const ordenEstado: Record<Estado, number> = {
    riesgo: 0,
    revisar: 1,
    bien: 2,
    sin_datos: 3,
  };
  return hallazgos
    .filter(
      (hallazgo) =>
        hallazgo.estado === "riesgo" || hallazgo.estado === "revisar",
    )
    .toSorted(
      (a, b) =>
        ordenEstado[a.estado] - ordenEstado[b.estado] ||
        ORDEN_PRIORIDADES.indexOf(a.id) - ORDEN_PRIORIDADES.indexOf(b.id),
    )
    .slice(0, 3)
    .map((hallazgo) => hallazgo.id);
}

export function armarInforme(
  datos: DatosCrudos,
  entrada: EntradaNormalizada,
  ahora: Date,
  duracionMs: number,
): Informe {
  const correo = evaluarProveedor(datos.mx);
  const hallazgos: Hallazgo[] = [
    evaluarSpf(datos, correo.proveedor, correo.recibeCorreo),
    evaluarDkim(datos, correo.proveedor, correo.recibeCorreo),
    evaluarDmarc(datos, correo.recibeCorreo),
  ];

  let nota: string | undefined;
  if (datos.web.host === null) {
    nota = "Este dominio no tiene web; revisamos solo el correo";
  } else {
    hallazgos.push(evaluarHttps(datos));
    if (datos.web.https?.ok) {
      hallazgos.push(
        evaluarCertificado(datos, ahora),
        evaluarEncabezados(datos),
      );
    }
    hallazgos.push(evaluarServidor(datos, ahora));
    if (datos.web.https?.ok) {
      const final = new URL(datos.web.https.valor.urlFinal).hostname;
      const dominioInicial = getDomain(datos.web.host, {
        allowPrivateDomains: false,
      });
      const dominioFinal = getDomain(final, { allowPrivateDomains: false });
      if (dominioInicial !== dominioFinal)
        nota = `La web redirige a ${final}; revisamos los encabezados de ese sitio.`;
    }
  }

  return {
    version: 1,
    dominio: entrada.dominio,
    dominioMostrado: entrada.dominioMostrado,
    fecha: ahora.toISOString(),
    correo,
    web: { host: datos.web.host, ...(nota ? { nota } : {}) },
    general: generalDe(hallazgos),
    hallazgos,
    prioridades: prioridadesDe(hallazgos),
    duracionMs,
  };
}
