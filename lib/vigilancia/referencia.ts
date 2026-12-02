import type { IdControl, Informe } from "@/lib/chequeo/modelo";

function prioridad(estado: string) {
  return estado === "riesgo" ? 0 : estado === "revisar" ? 1 : 2;
}

const orden: IdControl[] = [
  "dmarc",
  "spf",
  "certificado",
  "https",
  "servidor",
  "dkim",
  "encabezados",
];
const ordenInforme: IdControl[] = [
  "spf",
  "dkim",
  "dmarc",
  "https",
  "certificado",
  "encabezados",
  "servidor",
];

export function fusionarReferencia(
  referencia: Informe,
  actual: Informe,
  conservar = new Set<IdControl>(),
): Informe {
  const previos = new Map(
    referencia.hallazgos.map((control) => [control.id, control]),
  );
  const presentes = new Set(actual.hallazgos.map((control) => control.id));
  const hallazgos = actual.hallazgos.map((control) =>
    control.estado === "sin_datos" || conservar.has(control.id)
      ? (previos.get(control.id) ?? control)
      : control,
  );
  if (actual.web.host && referencia.web.host) {
    for (const previo of referencia.hallazgos) {
      if (previo.area === "web" && !presentes.has(previo.id))
        hallazgos.push(previo);
    }
  }
  hallazgos.sort(
    (a, b) => ordenInforme.indexOf(a.id) - ordenInforme.indexOf(b.id),
  );
  const prioridades = hallazgos
    .filter((control) => prioridad(control.estado) < 2)
    .toSorted(
      (a, b) =>
        prioridad(a.estado) - prioridad(b.estado) ||
        orden.indexOf(a.id) - orden.indexOf(b.id),
    );
  const principal = prioridades[0]?.estado;
  return {
    ...actual,
    hallazgos,
    prioridades: prioridades.slice(0, 3).map(({ id }) => id),
    general:
      principal === "riesgo" || principal === "revisar" ? principal : "bien",
  };
}
