import type { DatosCrudos, Hallazgo } from "@/lib/chequeo/modelo";

import { etiquetas, hallazgo } from "./comun";

const DOMINIOS_EJEMPLO = new Set([
  "example.com",
  "example.org",
  "example.net",
  "yourdomain.com",
  "tudominio.com",
  "midominio.com",
  "dominio.com",
  "domain.com",
  "ejemplo.com",
]);

function correoAEtapa(valor: string): string[] {
  return valor
    .split(",")
    .map(
      (parte) =>
        parte
          .trim()
          .replace(/^mailto:/iu, "")
          .split("!")[0]
          ?.split("@")[1]
          ?.toLowerCase() ?? "",
    )
    .filter(Boolean);
}

export function evaluarDmarc(
  datos: DatosCrudos,
  recibeCorreo: boolean,
): Hallazgo {
  if (!datos.dmarc.ok)
    return hallazgo("dmarc", "correo", "sin_datos", "dmarc.sin_datos", {});
  const registros = datos.dmarc.valor.filter((registro) =>
    /^v=dmarc1(?:\s*;|$)/iu.test(registro.trim()),
  );
  if (registros.length === 0) {
    const valor = recibeCorreo
      ? `v=DMARC1; p=none; rua=mailto:dmarc@${datos.dominio}`
      : "v=DMARC1; p=reject;";
    return hallazgo(
      "dmarc",
      "correo",
      "riesgo",
      "dmarc.ausente",
      {
        registro: "",
        politica: "",
        pct: 100,
        sp: "",
        rua: "",
        de: datos.dmarcDe,
      },
      {
        variables: { dominio: datos.dominio },
        registroSugerido: {
          tipo: "TXT",
          nombre: `_dmarc.${datos.dominio}`,
          valor,
        },
        ...(recibeCorreo
          ? {
              detalle:
                "Creá esa casilla para recibir reportes o poné una dirección que ya tengas.",
            }
          : {}),
      },
    );
  }
  if (registros.length > 1) {
    return hallazgo("dmarc", "correo", "riesgo", "dmarc.duplicado", {
      registro: registros.join(" | "),
      politica: "",
      pct: 100,
      sp: "",
      rua: "",
      de: datos.dmarcDe,
    });
  }

  const registro = registros[0] ?? "";
  const partes = etiquetas(registro);
  const heredado = datos.dmarcDe.replace(/^_dmarc\./u, "") !== datos.dominio;
  const politica =
    (heredado && partes.sp ? partes.sp : partes.p)?.toLowerCase() ?? "";
  const pctNumero = Number.parseInt(partes.pct ?? "100", 10);
  const pct = Number.isFinite(pctNumero) ? pctNumero : 100;
  const base = {
    registro,
    politica,
    pct,
    sp: partes.sp ?? "",
    rua: partes.rua ?? "",
    de: datos.dmarcDe,
  };
  if (!new Set(["none", "quarantine", "reject"]).has(politica)) {
    return hallazgo("dmarc", "correo", "riesgo", "dmarc.mal_formado", base);
  }
  if (politica === "none")
    return hallazgo("dmarc", "correo", "revisar", "dmarc.solo_observa", base);
  if (pct < 100) {
    return hallazgo("dmarc", "correo", "revisar", "dmarc.pct_parcial", base, {
      variables: { pct },
    });
  }
  if (!heredado && partes.sp?.toLowerCase() === "none") {
    return hallazgo(
      "dmarc",
      "correo",
      "revisar",
      "dmarc.subdominios_sin_proteccion",
      base,
    );
  }
  const reportes = [
    ...correoAEtapa(partes.rua ?? ""),
    ...correoAEtapa(partes.ruf ?? ""),
  ];
  if (reportes.some((dominio) => DOMINIOS_EJEMPLO.has(dominio))) {
    return hallazgo(
      "dmarc",
      "correo",
      "revisar",
      "dmarc.reportes_a_ejemplo",
      base,
    );
  }
  if (!partes.rua)
    return hallazgo("dmarc", "correo", "bien", "dmarc.sin_reportes", base);
  return hallazgo("dmarc", "correo", "bien", "dmarc.ok", base);
}
