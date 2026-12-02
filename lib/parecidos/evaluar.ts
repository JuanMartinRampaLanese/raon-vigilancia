import type { RiesgoParecido } from "@/lib/modelo";
import type { Variante } from "./generar";

export interface DnsParecidos {
  ns(dominio: string): Promise<string[]>;
  a(dominio: string): Promise<string[]>;
  aaaa(dominio: string): Promise<string[]>;
  mx(dominio: string): Promise<{ exchange: string }[]>;
}

export type Evaluacion = Variante &
  (
    | {
        estado: "activo";
        tieneWeb: boolean;
        tieneMx: boolean;
        riesgo: RiesgoParecido;
      }
    | { estado: "ausente" | "sin_datos" }
  );

async function evaluar(
  variante: Variante,
  dns: DnsParecidos,
): Promise<Evaluacion> {
  const { candidato } = variante;
  try {
    if (!(await dns.ns(candidato)).length)
      return { ...variante, estado: "ausente" };
    const [a, aaaa, mx] = await Promise.all([
      dns.a(candidato),
      dns.aaaa(candidato),
      dns.mx(candidato),
    ]);
    const tieneWeb = a.length + aaaa.length > 0;
    const tieneMx = mx.some(({ exchange }) =>
      Boolean(exchange.replace(/\.$/, "")),
    );
    return {
      ...variante,
      estado: "activo",
      tieneWeb,
      tieneMx,
      riesgo: tieneMx ? "alto" : tieneWeb ? "medio" : "bajo",
    };
  } catch {
    return { ...variante, estado: "sin_datos" };
  }
}

export async function evaluarParecidos(
  variantes: readonly Variante[],
  dns: DnsParecidos,
  opciones: {
    concurrencia?: number;
    signal?: AbortSignal;
    alEvaluar?: (resultado: Evaluacion, indice: number) => void;
  } = {},
) {
  const resultados: Evaluacion[] = [];
  let siguiente = 0;
  const trabajador = async () => {
    while (!opciones.signal?.aborted && siguiente < variantes.length) {
      const indice = siguiente++;
      const resultado = await evaluar(variantes[indice], dns);
      if (opciones.signal?.aborted) return;
      resultados[indice] = resultado;
      opciones.alEvaluar?.(resultado, indice);
    }
  };
  const trabajadores = Math.min(
    20,
    Math.max(1, opciones.concurrencia ?? 20),
    variantes.length,
  );
  await Promise.all(Array.from({ length: trabajadores }, trabajador));
  return resultados;
}
