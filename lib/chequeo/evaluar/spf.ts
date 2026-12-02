import type { DatosCrudos, Hallazgo, Proveedor, Resultado } from "@/lib/chequeo/modelo";

import { hallazgo } from "./comun";

const REGISTRO_SPF = /^v=spf1(?:\s|$)/iu;

interface MecanismoSpf {
  calificador: "+" | "-" | "~" | "?";
  valor: string;
}

function mecanismos(registro: string): MecanismoSpf[] {
  return registro
    .trim()
    .split(/\s+/u)
    .slice(1)
    .map((token) => {
      const primero = token[0];
      const tieneCalificador =
        primero === "+" ||
        primero === "-" ||
        primero === "~" ||
        primero === "?";
      return {
        calificador: tieneCalificador ? primero : "+",
        valor: (tieneCalificador ? token.slice(1) : token).toLowerCase(),
      };
    });
}

function registrosSpf(resultado: Resultado<string[]>): string[] {
  return resultado.ok
    ? resultado.valor.filter((registro) => REGISTRO_SPF.test(registro.trim()))
    : [];
}

function destinos(registro: string): string[] {
  const encontrados: string[] = [];
  for (const token of registro.trim().split(/\s+/u).slice(1)) {
    const limpio = token.replace(/^[+?~-]/u, "");
    const include = /^include:([^/\s]+)$/iu.exec(limpio);
    const redirect = /^redirect=([^/\s]+)$/iu.exec(limpio);
    if (include?.[1])
      encontrados.push(include[1].toLowerCase().replace(/\.$/, ""));
    if (redirect?.[1])
      encontrados.push(redirect[1].toLowerCase().replace(/\.$/, ""));
  }
  return encontrados;
}

function contarMecanismos(registro: string): number {
  return registro
    .trim()
    .split(/\s+/u)
    .slice(1)
    .map((token) => token.replace(/^[+?~-]/u, ""))
    .filter((token) =>
      /^(?:include:|a(?::|\/|$)|mx(?::|\/|$)|ptr(?::|\/|$)|exists:|redirect=)/iu.test(
        token,
      ),
    ).length;
}

interface ArbolSpf {
  consultas: number;
  registros: string[];
  roto: boolean;
  fallo: boolean;
}

function recorrerArbol(datos: DatosCrudos, raiz: string): ArbolSpf {
  const salida: ArbolSpf = {
    consultas: 0,
    registros: [raiz],
    roto: false,
    fallo: false,
  };
  const visitados = new Set<string>();

  const visitar = (registro: string): void => {
    salida.consultas += contarMecanismos(registro);
    for (const destino of destinos(registro)) {
      if (visitados.has(destino)) continue;
      visitados.add(destino);
      const resultado = datos.txtIncluidos[destino];
      if (!resultado) {
        salida.roto = true;
        continue;
      }
      if (!resultado.ok) {
        salida.fallo = true;
        continue;
      }
      const encontrados = registrosSpf(resultado);
      if (encontrados.length === 0) {
        salida.roto = true;
        continue;
      }
      for (const incluido of encontrados) {
        salida.registros.push(incluido);
        visitar(incluido);
      }
    }
  };

  visitar(raiz);
  return salida;
}

function sugerido(
  dominio: string,
  proveedor: Proveedor,
  recibeCorreo: boolean,
): Hallazgo["registroSugerido"] {
  let valor: string | null = null;
  if (!recibeCorreo) valor = "v=spf1 -all";
  else if (proveedor === "google")
    valor = "v=spf1 include:_spf.google.com ~all";
  else if (proveedor === "microsoft")
    valor = "v=spf1 include:spf.protection.outlook.com -all";
  else if (proveedor === "cloudflare")
    valor = "v=spf1 include:_spf.mx.cloudflare.net ~all";
  if (!valor) return undefined;
  return { tipo: "TXT", nombre: dominio, valor };
}

export function evaluarSpf(
  datos: DatosCrudos,
  proveedor: Proveedor,
  recibeCorreo: boolean,
): Hallazgo {
  if (!datos.txtRaiz.ok)
    return hallazgo("spf", "correo", "sin_datos", "spf.sin_datos", {});
  const encontrados = registrosSpf(datos.txtRaiz);
  if (encontrados.length === 0) {
    return hallazgo(
      "spf",
      "correo",
      "riesgo",
      "spf.ausente",
      { registro: "", final: "", consultas: 0 },
      {
        registroSugerido: sugerido(datos.dominio, proveedor, recibeCorreo),
        ...(proveedor === "otro" ||
        proveedor === "zoho" ||
        proveedor === "desconocido"
          ? {
              queHacer:
                "Pedile a tu proveedor de correo el registro SPF que corresponde publicar.",
            }
          : {}),
      },
    );
  }
  if (encontrados.length > 1) {
    return hallazgo("spf", "correo", "riesgo", "spf.duplicado", {
      registro: encontrados.join(" | "),
      final: "",
      consultas: 0,
    });
  }

  const registro = encontrados[0] ?? "";
  const arbol = recorrerArbol(datos, registro);
  const tokens = mecanismos(registro);
  const base = {
    registro,
    final: registro.trim().split(/\s+/u).at(-1) ?? "",
    consultas: arbol.consultas,
  };
  if (arbol.fallo)
    return hallazgo("spf", "correo", "sin_datos", "spf.sin_datos", base);
  if (
    tokens.some((token) => token.valor === "all" && token.calificador === "+")
  ) {
    return hallazgo("spf", "correo", "riesgo", "spf.permite_todo", base);
  }
  if (arbol.consultas > 10) {
    return hallazgo(
      "spf",
      "correo",
      "riesgo",
      "spf.demasiadas_consultas",
      base,
    );
  }
  if (arbol.roto)
    return hallazgo("spf", "correo", "revisar", "spf.include_roto", base);

  const todos = arbol.registros.join(" ").toLowerCase();
  const faltaProveedor =
    (proveedor === "google" && !todos.includes("include:_spf.google.com")) ||
    (proveedor === "microsoft" &&
      !todos.includes("include:spf.protection.outlook.com"));
  if (faltaProveedor)
    return hallazgo("spf", "correo", "revisar", "spf.falta_proveedor", base);
  if (
    tokens.some(
      (token) => token.valor === "all" && token.calificador === "?",
    ) ||
    (!tokens.some((token) => token.valor === "all") &&
      !tokens.some((token) => token.valor.startsWith("redirect=")))
  ) {
    return hallazgo("spf", "correo", "revisar", "spf.neutral", base);
  }
  if (
    tokens.some(
      (token) => token.valor === "ptr" || token.valor.startsWith("ptr:"),
    )
  ) {
    return hallazgo("spf", "correo", "revisar", "spf.ptr", base);
  }
  return hallazgo("spf", "correo", "bien", "spf.ok", base);
}
