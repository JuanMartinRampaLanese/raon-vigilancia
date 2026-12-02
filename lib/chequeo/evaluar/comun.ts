import type { Area, Estado, Hallazgo, IdControl } from "@/lib/chequeo/modelo";
import { obtenerTexto, TITULOS } from "@/lib/chequeo/textos";

export function hallazgo(
  id: IdControl,
  area: Area,
  estado: Estado,
  codigo: string,
  datos: Hallazgo["datos"],
  opciones: {
    variables?: Record<string, string | number | boolean | null | undefined>;
    queHacer?: string;
    detalle?: string;
    registroSugerido?: Hallazgo["registroSugerido"];
  } = {},
): Hallazgo {
  const texto = obtenerTexto(codigo, opciones.variables);
  return {
    id,
    area,
    estado,
    codigo,
    titulo: TITULOS[id],
    resumen: texto.resumen,
    ...((opciones.queHacer ?? texto.queHacer)
      ? { queHacer: opciones.queHacer ?? texto.queHacer }
      : {}),
    ...((opciones.detalle ?? texto.detalle)
      ? { detalle: opciones.detalle ?? texto.detalle }
      : {}),
    ...(opciones.registroSugerido
      ? { registroSugerido: opciones.registroSugerido }
      : {}),
    datos,
  };
}

export function etiquetas(registro: string): Record<string, string> {
  return Object.fromEntries(
    registro
      .split(";")
      .map((parte) => parte.trim())
      .filter(Boolean)
      .map((parte) => {
        const indice = parte.indexOf("=");
        return indice === -1
          ? [parte.toLowerCase(), ""]
          : [
              parte.slice(0, indice).trim().toLowerCase(),
              parte.slice(indice + 1).trim(),
            ];
      }),
  );
}
