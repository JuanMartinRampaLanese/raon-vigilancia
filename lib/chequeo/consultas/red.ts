import type { Certificado, MotivoFallo, Resultado } from "@/lib/chequeo/modelo";

export interface RespuestaHttpCruda {
  estado: number;
  encabezados: Record<string, string>;
  location?: string;
}

export interface Red {
  resolverMx(
    dominio: string,
    signal?: AbortSignal,
  ): Promise<Resultado<{ prioridad: number; host: string }[]>>;
  resolverTxt(
    nombre: string,
    signal?: AbortSignal,
  ): Promise<Resultado<string[]>>;
  resolverNs(
    nombre: string,
    signal?: AbortSignal,
  ): Promise<Resultado<string[]>>;
  resolverIps(
    nombre: string,
    signal?: AbortSignal,
  ): Promise<Resultado<string[]>>;
  solicitar(
    url: URL,
    ip: string,
    signal?: AbortSignal,
  ): Promise<Resultado<RespuestaHttpCruda>>;
  obtenerCertificado(
    host: string,
    ip: string,
    signal?: AbortSignal,
  ): Promise<Resultado<Certificado>>;
}

export function fallo(motivo: MotivoFallo): Resultado<never> {
  return { ok: false, motivo };
}
