export type Rpc = (
  nombre: string,
  argumentos?: Record<string, unknown>,
) => Promise<unknown>;

export function transporteSupabase(
  {
    url,
    clave,
    token,
    signal,
  }: {
    url: string;
    clave: string;
    token?: string;
    signal?: AbortSignal;
  },
  pedir: typeof fetch = fetch,
) {
  async function llamar(
    ruta: string,
    metodo: string,
    datos?: unknown,
  ): Promise<unknown> {
    const plazo = AbortSignal.timeout(4_000);
    const respuesta = await pedir(`${url}/rest/v1/${ruta}`, {
      method: metodo,
      headers: {
        apikey: clave,
        ...(token || clave.startsWith("ey")
          ? { Authorization: `Bearer ${token ?? clave}` }
          : {}),
        "Content-Type": "application/json",
      },
      body: datos === undefined ? undefined : JSON.stringify(datos),
      cache: "no-store",
      signal: signal ? AbortSignal.any([signal, plazo]) : plazo,
    });
    if (!respuesta.ok)
      throw new Error("No pudimos completar la operación en Supabase.");
    const texto = await respuesta.text();
    return texto ? (JSON.parse(texto) as unknown) : undefined;
  }
  return {
    rpc: ((nombre, argumentos = {}) =>
      llamar(`rpc/${nombre}`, "POST", argumentos)) satisfies Rpc,
    llamar,
  };
}
