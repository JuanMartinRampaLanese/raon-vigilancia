import ipaddr from "ipaddr.js";

import type { Resultado } from "@/lib/chequeo/modelo";

import type { Red } from "./red";

export class ErrorSsrf extends Error {
  constructor(mensaje = "El destino no es una dirección pública permitida.") {
    super(mensaje);
    this.name = "ErrorSsrf";
  }
}

export function esIpPublica(ip: string): boolean {
  if (!ipaddr.isValid(ip)) return false;
  const direccion = ipaddr.parse(ip);
  if (
    direccion.kind() === "ipv6" &&
    "isIPv4MappedAddress" in direccion &&
    direccion.isIPv4MappedAddress()
  ) {
    return false;
  }
  return direccion.range() === "unicast";
}

export function validarIps(ips: string[]): string[] {
  if (ips.length === 0 || ips.some((ip) => !esIpPublica(ip)))
    throw new ErrorSsrf();
  return ips;
}

export function validarUrlSalida(url: URL): void {
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new ErrorSsrf("Solo se permiten direcciones HTTP y HTTPS.");
  }
  const puerto = url.port || (url.protocol === "https:" ? "443" : "80");
  if (puerto !== "80" && puerto !== "443") {
    throw new ErrorSsrf("Solo se permiten los puertos 80 y 443.");
  }
  if (url.username || url.password)
    throw new ErrorSsrf("La dirección no puede incluir credenciales.");
}

export async function resolverDestino(
  red: Red,
  host: string,
  signal?: AbortSignal,
): Promise<Resultado<string>> {
  const resultado = await red.resolverIps(host, signal);
  if (!resultado.ok) return resultado;
  try {
    return { ok: true, valor: validarIps(resultado.valor)[0] ?? "" };
  } catch {
    return { ok: false, motivo: "error" };
  }
}
