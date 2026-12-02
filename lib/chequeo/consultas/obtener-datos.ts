import { evaluarProveedor } from "@/lib/chequeo/evaluar";
import type {
  DatosCrudos,
  EntradaNormalizada,
  MotivoFallo,
  Resultado,
} from "@/lib/chequeo/modelo";

import { pedirConRedirecciones } from "./http-seguro";
import type { Red } from "./red";
import { resolverDestino } from "./ssrf";

export const SELECTORES_DKIM = [
  "google",
  "selector1",
  "selector2",
  "default",
  "k1",
  "k2",
  "k3",
  "mail",
  "dkim",
  "s1",
  "s2",
  "smtp",
  "zoho",
  "zmail",
  "resend",
  "mandrill",
  "cf2024-1",
  "protonmail",
  "protonmail2",
  "protonmail3",
] as const;

export interface OpcionesConsulta {
  selector?: string;
  signal?: AbortSignal;
  tiempoMaximoMs?: number;
}

function selectoresOrdenados(
  proveedor: ReturnType<typeof evaluarProveedor>["proveedor"],
  extra?: string,
): string[] {
  const prioritarios: Record<string, string[]> = {
    google: ["google"],
    microsoft: ["selector1", "selector2"],
    zoho: ["zoho", "zmail"],
    cloudflare: ["cf2024-1"],
  };
  return [
    ...(prioritarios[proveedor] ?? []),
    ...(extra ? [extra] : []),
    ...SELECTORES_DKIM,
  ].filter((selector, indice, todos) => todos.indexOf(selector) === indice);
}

function consultarConAbort<T>(
  signal: AbortSignal,
  consulta: () => Promise<Resultado<T>>,
): Promise<Resultado<T>> {
  if (signal.aborted) return Promise.resolve({ ok: false, motivo: "timeout" });
  return new Promise((resolve) => {
    let termino = false;
    const terminar = (resultado: Resultado<T>): void => {
      if (termino) return;
      termino = true;
      signal.removeEventListener("abort", abortar);
      resolve(resultado);
    };
    const abortar = (): void => terminar({ ok: false, motivo: "timeout" });
    signal.addEventListener("abort", abortar, { once: true });
    void consulta().then(
      (resultado) => terminar(resultado),
      () => terminar({ ok: false, motivo: "error" }),
    );
  });
}

function redAbortable(red: Red, signal: AbortSignal): Red {
  return {
    resolverMx: (dominio) =>
      consultarConAbort(signal, () => red.resolverMx(dominio, signal)),
    resolverTxt: (nombre) =>
      consultarConAbort(signal, () => red.resolverTxt(nombre, signal)),
    resolverNs: (nombre) =>
      consultarConAbort(signal, () => red.resolverNs(nombre, signal)),
    resolverIps: (nombre) =>
      consultarConAbort(signal, () => red.resolverIps(nombre, signal)),
    solicitar: (url, ip) =>
      consultarConAbort(signal, () => red.solicitar(url, ip, signal)),
    obtenerCertificado: (host, ip) =>
      consultarConAbort(signal, () => red.obtenerCertificado(host, ip, signal)),
  };
}

function destinosSpf(registros: string[]): string[] {
  return registros.flatMap((registro) =>
    registro
      .trim()
      .split(/\s+/u)
      .slice(1)
      .flatMap((token) => {
        const limpio = token.replace(/^[+?~-]/u, "");
        const encontrado = /^(?:include:|redirect=)([^/\s]+)$/iu.exec(
          limpio,
        )?.[1];
        return encontrado ? [encontrado.toLowerCase().replace(/\.$/, "")] : [];
      }),
  );
}

async function consultarIncluidos(
  red: Red,
  txtRaiz: Resultado<string[]>,
  signal?: AbortSignal,
): Promise<Record<string, Resultado<string[]>>> {
  const salida: Record<string, Resultado<string[]>> = {};
  if (!txtRaiz.ok) return salida;
  const pendientes = destinosSpf(
    txtRaiz.valor.filter((registro) => /^v=spf1(?:\s|$)/iu.test(registro)),
  );
  while (pendientes.length > 0 && Object.keys(salida).length < 12) {
    const destino = pendientes.shift();
    if (!destino || destino in salida) continue;
    const resultado = await red.resolverTxt(destino, signal);
    salida[destino] = resultado;
    if (resultado.ok) {
      pendientes.push(
        ...destinosSpf(
          resultado.valor.filter((registro) =>
            /^v=spf1(?:\s|$)/iu.test(registro),
          ),
        ),
      );
    }
  }
  return salida;
}

async function correo(
  entrada: EntradaNormalizada,
  red: Red,
  selector: string | undefined,
  signal: AbortSignal,
): Promise<
  Pick<
    DatosCrudos,
    "mx" | "txtRaiz" | "txtIncluidos" | "dmarc" | "dmarcDe" | "dkim"
  >
> {
  const [mx, txtRaiz, dmarcPropio] = await Promise.all([
    red.resolverMx(entrada.dominio, signal),
    red.resolverTxt(entrada.dominio, signal),
    red.resolverTxt(`_dmarc.${entrada.dominio}`, signal),
  ]);
  const proveedor = evaluarProveedor(mx).proveedor;
  const consultasDkim = selectoresOrdenados(proveedor, selector);
  const [txtIncluidos, dkim] = await Promise.all([
    consultarIncluidos(red, txtRaiz, signal),
    Promise.all(
      consultasDkim.map(
        async (nombre) =>
          [
            nombre,
            await red.resolverTxt(
              `${nombre}._domainkey.${entrada.dominio}`,
              signal,
            ),
          ] as const,
      ),
    ).then((entradas) => Object.fromEntries(entradas)),
  ]);

  let dmarc = dmarcPropio;
  let dmarcDe = `_dmarc.${entrada.dominio}`;
  if (
    dmarcPropio.ok &&
    dmarcPropio.valor.length === 0 &&
    entrada.dominio !== entrada.organizacional
  ) {
    dmarcDe = `_dmarc.${entrada.organizacional}`;
    dmarc = await red.resolverTxt(dmarcDe, signal);
  }
  return { mx, txtRaiz, txtIncluidos, dmarc, dmarcDe, dkim };
}

async function hostWeb(
  entrada: EntradaNormalizada,
  red: Red,
  signal: AbortSignal,
): Promise<{ host: string | null; error?: MotivoFallo }> {
  const raiz = await red.resolverIps(entrada.dominio, signal);
  if (!raiz.ok) return { host: entrada.dominio, error: raiz.motivo };
  if (raiz.valor.length > 0) return { host: entrada.dominio };
  const www = `www.${entrada.dominio}`;
  const alternativo = await red.resolverIps(www, signal);
  if (!alternativo.ok) return { host: www, error: alternativo.motivo };
  return { host: alternativo.valor.length > 0 ? www : null };
}

async function web(
  entrada: EntradaNormalizada,
  red: Red,
  signal: AbortSignal,
): Promise<DatosCrudos["web"]> {
  const destino = await hostWeb(entrada, red, signal);
  if (destino.host === null)
    return { host: null, https: null, http: null, certificado: null };
  if (destino.error) {
    const error = { ok: false, motivo: destino.error } as const;
    return {
      host: destino.host,
      https: error,
      http: error,
      certificado: error,
    };
  }
  const host = destino.host;
  const certificado = (async () => {
    const ip = await resolverDestino(red, host, signal);
    return ip.ok ? await red.obtenerCertificado(host, ip.valor, signal) : ip;
  })();
  const [https, http, cert] = await Promise.all([
    pedirConRedirecciones(red, new URL(`https://${host}/`), signal),
    pedirConRedirecciones(red, new URL(`http://${host}/`), signal),
    certificado,
  ]);
  return { host, https, http, certificado: cert };
}

export async function obtenerDatos(
  entrada: EntradaNormalizada,
  opciones: OpcionesConsulta,
  red: Red,
): Promise<DatosCrudos> {
  const controlador = new AbortController();
  const temporizador = setTimeout(
    () => controlador.abort(),
    opciones.tiempoMaximoMs ?? 12_000,
  );
  const signal = opciones.signal
    ? AbortSignal.any([opciones.signal, controlador.signal])
    : controlador.signal;
  const redConAbort = redAbortable(red, signal);
  try {
    const [datosCorreo, datosWeb] = await Promise.all([
      correo(entrada, redConAbort, opciones.selector, signal),
      web(entrada, redConAbort, signal),
    ]);
    return {
      dominio: entrada.dominio,
      organizacional: entrada.organizacional,
      ...datosCorreo,
      web: datosWeb,
    };
  } finally {
    clearTimeout(temporizador);
  }
}

export async function dominioExiste(
  organizacional: string,
  red: Red,
  signal?: AbortSignal,
): Promise<Resultado<boolean>> {
  const resultado = await red.resolverNs(organizacional, signal);
  return resultado.ok
    ? { ok: true, valor: resultado.valor.length > 0 }
    : resultado;
}
