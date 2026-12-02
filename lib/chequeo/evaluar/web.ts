import type { DatosCrudos, Hallazgo, RespuestaWeb } from "@/lib/chequeo/modelo";
import { FIN_SOPORTE_PHP, formatearFecha } from "@/lib/chequeo/textos";

import { hallazgo } from "./comun";

const ENCABEZADOS_PARA_COPIAR = {
  hsts: "Strict-Transport-Security: max-age=15552000",
  csp: "Content-Security-Policy: frame-ancestors 'none'",
  nosniff: "X-Content-Type-Options: nosniff",
  clickjacking: "X-Frame-Options: DENY",
  referrer: "Referrer-Policy: no-referrer",
} as const;

function respondio(
  resultado: DatosCrudos["web"]["https"],
): resultado is { ok: true; valor: RespuestaWeb } {
  return resultado !== null && resultado.ok;
}

export function evaluarHttps(datos: DatosCrudos): Hallazgo {
  const https = datos.web.https;
  const http = datos.web.http;
  if (
    (https && !https.ok && https.motivo === "timeout") ||
    (https && !https.ok && http && !http.ok)
  ) {
    return hallazgo("https", "web", "sin_datos", "https.sin_datos", {});
  }
  if (https && !https.ok && respondio(http)) {
    return hallazgo("https", "web", "riesgo", "https.ausente", {
      url: http.valor.urlFinal,
    });
  }
  if (!respondio(https))
    return hallazgo("https", "web", "sin_datos", "https.sin_datos", {});
  if (
    respondio(http) &&
    !http.valor.urlFinal.toLowerCase().startsWith("https://")
  ) {
    return hallazgo("https", "web", "revisar", "https.sin_redireccion", {
      url: https.valor.urlFinal,
    });
  }
  return hallazgo("https", "web", "bien", "https.ok", {
    url: https.valor.urlFinal,
  });
}

export function evaluarCertificado(datos: DatosCrudos, ahora: Date): Hallazgo {
  const resultado = datos.web.certificado;
  if (!resultado || !resultado.ok) {
    return hallazgo(
      "certificado",
      "web",
      "sin_datos",
      "certificado.sin_datos",
      {},
    );
  }
  const certificado = resultado.valor;
  const dias = Math.floor(
    (new Date(certificado.venceEl).getTime() - ahora.getTime()) / 86_400_000,
  );
  const base = {
    venceEl: certificado.venceEl,
    dias,
    emisor: certificado.emisor,
    protocolo: certificado.protocolo,
  };
  if (dias < 0 || certificado.error === "CERT_HAS_EXPIRED") {
    return hallazgo(
      "certificado",
      "web",
      "riesgo",
      "certificado.vencido",
      base,
    );
  }
  if (certificado.error === "ERR_TLS_CERT_ALTNAME_INVALID") {
    return hallazgo("certificado", "web", "riesgo", "certificado.nombre", base);
  }
  if (!certificado.valido) {
    return hallazgo(
      "certificado",
      "web",
      "riesgo",
      "certificado.no_confiable",
      base,
    );
  }
  if (dias <= 7) {
    return hallazgo(
      "certificado",
      "web",
      "riesgo",
      "certificado.por_vencer",
      base,
      {
        variables: { dias },
      },
    );
  }
  if (dias <= 20) {
    return hallazgo(
      "certificado",
      "web",
      "revisar",
      "certificado.por_vencer",
      base,
      {
        variables: { dias },
      },
    );
  }
  return hallazgo("certificado", "web", "bien", "certificado.ok", base, {
    variables: { fecha: formatearFecha(certificado.venceEl) },
  });
}

export function evaluarEncabezados(datos: DatosCrudos): Hallazgo {
  const resultado = datos.web.https;
  if (!respondio(resultado)) {
    return hallazgo(
      "encabezados",
      "web",
      "sin_datos",
      "encabezados.sin_datos",
      {},
    );
  }
  const headers = resultado.valor.encabezados;
  const hstsValor = headers["strict-transport-security"] ?? "";
  const maxAge = /(?:^|;)\s*max-age\s*=\s*(\d+)/iu.exec(hstsValor)?.[1];
  const cspValor = headers["content-security-policy"] ?? "";
  const controles = {
    hsts: Number(maxAge ?? 0) >= 15_552_000,
    csp: Boolean(cspValor),
    nosniff:
      headers["x-content-type-options"]?.toLowerCase().trim() === "nosniff",
    clickjacking:
      ["deny", "sameorigin"].includes(
        headers["x-frame-options"]?.toLowerCase().trim() ?? "",
      ) || /(?:^|;)\s*frame-ancestors\s+/iu.test(cspValor),
    referrer:
      Boolean(headers["referrer-policy"]) &&
      headers["referrer-policy"]?.toLowerCase().trim() !== "unsafe-url",
  };
  const nombres = Object.keys(controles) as Array<keyof typeof controles>;
  const faltantes = nombres.filter((nombre) => !controles[nombre]);
  const faltan = faltantes.join(", ");
  return hallazgo(
    "encabezados",
    "web",
    faltan ? "revisar" : "bien",
    faltan ? "encabezados.faltan" : "encabezados.ok",
    controles,
    {
      variables: { faltan },
      ...(faltan
        ? {
            detalle: faltantes
              .map((nombre) => ENCABEZADOS_PARA_COPIAR[nombre])
              .join("\n"),
          }
        : {}),
    },
  );
}

function fechaMontevideo(ahora: Date): string {
  const partes = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "America/Montevideo",
  }).formatToParts(ahora);
  const valor = (tipo: Intl.DateTimeFormatPartTypes): string =>
    partes.find((parte) => parte.type === tipo)?.value ?? "";
  return `${valor("year")}-${valor("month")}-${valor("day")}`;
}

export function evaluarServidor(datos: DatosCrudos, ahora: Date): Hallazgo {
  const respuesta = respondio(datos.web.https)
    ? datos.web.https.valor
    : respondio(datos.web.http)
      ? datos.web.http.valor
      : null;
  if (!respuesta)
    return hallazgo("servidor", "web", "sin_datos", "servidor.sin_datos", {});
  const visible = [
    respuesta.encabezados.server,
    respuesta.encabezados["x-powered-by"],
  ]
    .filter((valor): valor is string => Boolean(valor))
    .join("; ");
  const php = /\bPHP\/(\d+)\.(\d+)(?:\.\d+)?/iu.exec(visible);
  if (php?.[1] && php[2]) {
    const version = `${php[1]}.${php[2]}`;
    const numero = Number(version);
    const fin = FIN_SOPORTE_PHP[version];
    if (numero < 7.4 || (fin && fechaMontevideo(ahora) > fin)) {
      return hallazgo(
        "servidor",
        "web",
        "riesgo",
        "servidor.php_sin_soporte",
        { version },
        {
          variables: { version },
        },
      );
    }
  }
  if (/\d+\.\d+/u.test(visible)) {
    return hallazgo("servidor", "web", "revisar", "servidor.muestra_version", {
      encabezados: visible,
    });
  }
  return hallazgo("servidor", "web", "bien", "servidor.ok", {
    encabezados: visible,
  });
}
