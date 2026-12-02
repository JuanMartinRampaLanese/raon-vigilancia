import { createPublicKey } from "node:crypto";

import type { DatosCrudos, Hallazgo, Proveedor } from "@/lib/chequeo/modelo";
import { indicacionDkim } from "@/lib/chequeo/textos";

import { etiquetas, hallazgo } from "./comun";

function bitsClave(valor: string): number | null {
  try {
    const clave = createPublicKey({
      key: Buffer.from(valor, "base64"),
      format: "der",
      type: "spki",
    });
    return clave.asymmetricKeyDetails?.modulusLength ?? null;
  } catch {
    return null;
  }
}

export function evaluarDkim(
  datos: DatosCrudos,
  proveedor: Proveedor,
  recibeCorreo: boolean,
): Hallazgo {
  if (!recibeCorreo)
    return hallazgo("dkim", "correo", "bien", "dkim.no_aplica", {
      selectores: "",
      bits: 0,
    });

  const resultados = Object.entries(datos.dkim);
  if (
    resultados.length === 0 ||
    resultados.every(([, resultado]) => !resultado.ok)
  ) {
    return hallazgo("dkim", "correo", "sin_datos", "dkim.sin_datos", {
      selectores: "",
      bits: 0,
    });
  }

  const encontradas: string[] = [];
  const bits: number[] = [];
  let fuertes = false;
  let revocadas = 0;

  for (const [selector, resultado] of resultados) {
    if (!resultado.ok) continue;
    for (const registro of resultado.valor) {
      const partes = etiquetas(registro);
      if (!("p" in partes)) continue;
      encontradas.push(selector);
      if (partes.p === "") {
        revocadas += 1;
        continue;
      }
      if (partes.k?.toLowerCase() === "ed25519") {
        fuertes = true;
        bits.push(256);
        continue;
      }
      const largo = bitsClave(partes.p ?? "");
      if (largo !== null) {
        bits.push(largo);
        if (largo >= 2048) fuertes = true;
      }
    }
  }

  const base = {
    selectores: [...new Set(encontradas)].join(", "),
    bits: bits.length ? Math.max(...bits) : 0,
  };
  if (fuertes) return hallazgo("dkim", "correo", "bien", "dkim.ok", base);
  if (bits.length > 0) {
    return hallazgo("dkim", "correo", "revisar", "dkim.clave_corta", base, {
      variables: base,
    });
  }
  if (revocadas > 0 && revocadas === encontradas.length) {
    return hallazgo("dkim", "correo", "revisar", "dkim.revocada", base, {
      queHacer: indicacionDkim(proveedor),
    });
  }
  return hallazgo("dkim", "correo", "revisar", "dkim.no_encontrado", base, {
    queHacer: indicacionDkim(proveedor),
  });
}
