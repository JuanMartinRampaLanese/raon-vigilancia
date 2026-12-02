import { Resolver } from "node:dns/promises";
import type { DnsParecidos } from "./evaluar";

export function dnsNode(signal?: AbortSignal): DnsParecidos {
  const resolver = new Resolver({ timeout: 3000, tries: 1 });
  signal?.addEventListener("abort", () => resolver.cancel(), { once: true });
  async function consulta<T>(
    resolverRegistro: () => Promise<T[]>,
  ): Promise<T[]> {
    if (signal?.aborted) throw signal.reason;
    try {
      return await resolverRegistro();
    } catch (error) {
      if (
        error instanceof Error &&
        "code" in error &&
        (error.code === "ENODATA" || error.code === "ENOTFOUND")
      )
        return [];
      throw error;
    }
  }
  return {
    ns: (candidato) => consulta(() => resolver.resolveNs(candidato)),
    a: (candidato) => consulta(() => resolver.resolve4(candidato)),
    aaaa: (candidato) => consulta(() => resolver.resolve6(candidato)),
    mx: (candidato) => consulta(() => resolver.resolveMx(candidato)),
  };
}
