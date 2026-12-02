import { isIP } from "node:net";
import { domainToASCII, domainToUnicode } from "node:url";

import { parse } from "tldts";

import type { CodigoErrorDominio, ResultadoNormalizacion } from "@/lib/chequeo/modelo";

import { CASILLAS_GRATUITAS } from "./casillas-gratuitas";

const MENSAJES: Record<CodigoErrorDominio, string> = {
  vacio: "Escribí un dominio o una dirección de correo.",
  muy_largo: "Ese dominio es demasiado largo.",
  caracteres_invalidos:
    "No pudimos reconocer ese dominio. Revisá cómo lo escribiste.",
  es_ip: "Escribí un dominio, no una dirección IP.",
  no_publico: "Escribí un dominio público completo.",
  es_sufijo:
    "Eso es una terminación, escribí el dominio completo (por ejemplo, tuempresa.com.uy).",
  casilla_gratuita:
    "Usás una casilla gratuita, así que no hay un dominio tuyo para revisar. En tu caso lo que más importa es que la cuenta tenga verificación en dos pasos y saber quién tiene la contraseña.",
  inexistente: "Ese dominio no existe. Revisá cómo lo escribiste.",
};

function error(codigo: CodigoErrorDominio): ResultadoNormalizacion {
  return { ok: false, error: { codigo, mensaje: MENSAJES[codigo] } };
}

function extraerHost(texto: string): string | null {
  const sinEspacios = texto.trim();
  if (!sinEspacios) return null;

  const pareceCorreo =
    !sinEspacios.includes("://") && sinEspacios.includes("@");
  if (pareceCorreo) {
    const partes = sinEspacios.split("@");
    const host = partes.at(-1);
    return host && partes.length === 2 ? host : "";
  }

  try {
    const url = new URL(
      sinEspacios.includes("://") ? sinEspacios : `http://${sinEspacios}`,
    );
    return url.hostname;
  } catch {
    return "";
  }
}

export function normalizar(texto: string): ResultadoNormalizacion {
  const hostExtraido = extraerHost(texto);
  if (hostExtraido === null) return error("vacio");
  if (!hostExtraido) return error("caracteres_invalidos");

  const mostrado = domainToUnicode(hostExtraido)
    .toLowerCase()
    .replace(/\.$/, "")
    .replace(/^www\./, "");
  if (mostrado.length > 253) return error("muy_largo");
  if (isIP(mostrado) !== 0) return error("es_ip");

  const dominio = domainToASCII(mostrado).toLowerCase();
  if (!dominio || dominio.length > 253)
    return error(dominio ? "muy_largo" : "caracteres_invalidos");
  if (isIP(dominio) !== 0) return error("es_ip");

  const etiquetas = dominio.split(".");
  const etiquetasValidas = etiquetas.every(
    (etiqueta) =>
      etiqueta.length >= 1 &&
      etiqueta.length <= 63 &&
      /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/u.test(etiqueta),
  );
  if (!etiquetasValidas) return error("caracteres_invalidos");

  if (
    dominio === "localhost" ||
    etiquetas.length === 1 ||
    [".local", ".internal", ".lan", ".home.arpa"].some((final) =>
      dominio.endsWith(final),
    )
  ) {
    return error("no_publico");
  }

  const analisis = parse(dominio, { allowPrivateDomains: false });
  if (
    analisis.isIcann &&
    !analisis.domain &&
    analisis.publicSuffix === dominio
  ) {
    return error("es_sufijo");
  }
  if (!analisis.isIcann || !analisis.domain) return error("no_publico");

  const organizacional = analisis.domain;
  if (CASILLAS_GRATUITAS.has(organizacional)) return error("casilla_gratuita");

  return {
    ok: true,
    valor: { dominio, dominioMostrado: mostrado, organizacional },
  };
}

export function mensajeErrorDominio(codigo: CodigoErrorDominio): string {
  return MENSAJES[codigo];
}
