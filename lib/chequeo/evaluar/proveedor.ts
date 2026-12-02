import type { DatosCrudos, Proveedor } from "@/lib/chequeo/modelo";

export interface CorreoEvaluado {
  proveedor: Proveedor;
  recibeCorreo: boolean;
  mx: string[];
}

export function evaluarProveedor(mx: DatosCrudos["mx"]): CorreoEvaluado {
  if (!mx.ok) {
    return { proveedor: "desconocido", recibeCorreo: true, mx: [] };
  }
  if (
    mx.valor.length === 0 ||
    mx.valor.some((entrada) => entrada.host === ".")
  ) {
    return {
      proveedor: "ninguno",
      recibeCorreo: false,
      mx: mx.valor.map((x) => x.host),
    };
  }

  const hosts = mx.valor.map((entrada) =>
    entrada.host.toLowerCase().replace(/\.$/, ""),
  );
  const coincide = (finales: string[]): boolean =>
    hosts.some((host) =>
      finales.some((final) => host === final || host.endsWith(`.${final}`)),
    );

  let proveedor: Proveedor = "otro";
  if (
    hosts.some(
      (host) =>
        host === "aspmx.l.google.com" ||
        host.endsWith(".aspmx.l.google.com") ||
        host === "smtp.google.com" ||
        host.endsWith(".googlemail.com"),
    )
  ) {
    proveedor = "google";
  } else if (coincide(["mail.protection.outlook.com", "mx.microsoft"])) {
    proveedor = "microsoft";
  } else if (coincide(["zoho.com", "zoho.eu"])) {
    proveedor = "zoho";
  } else if (coincide(["mx.cloudflare.net"])) {
    proveedor = "cloudflare";
  }

  return { proveedor, recibeCorreo: true, mx: hosts };
}
