import type { Estado, Hallazgo, IdControl, Informe } from "@/lib/chequeo/modelo";
import { TITULOS } from "@/lib/chequeo/textos";

type ResultadoControl = Pick<Hallazgo, "estado" | "codigo">;

export interface Cambio {
  id: IdControl;
  tipo: "empeoro" | "mejoro" | "cambio";
  antes: ResultadoControl | null;
  despues: ResultadoControl | null;
  mensaje: string;
}

const GRAVEDAD = { bien: 0, revisar: 1, riesgo: 2 };
const ESTADOS: Record<keyof typeof GRAVEDAD, string> = {
  bien: "Bien",
  revisar: "Revisar",
  riesgo: "Riesgo",
};

function resultado(control?: Hallazgo): ResultadoControl | null {
  return control ? { estado: control.estado, codigo: control.codigo } : null;
}

function cambioDeControl(
  id: IdControl,
  anterior?: Hallazgo,
  actual?: Hallazgo,
): Pick<Cambio, "tipo" | "mensaje"> | undefined {
  const antes: Estado | undefined = anterior?.estado;
  const despues: Estado | undefined = actual?.estado;
  if (antes === "sin_datos" || despues === "sin_datos") return;

  const titulo = TITULOS[id];
  if (!antes || !despues) {
    return {
      tipo: "cambio",
      mensaje: antes
        ? `El informe dejó de incluir el control «${titulo}».`
        : `El informe incorporó el control «${titulo}».`,
    };
  }
  if (antes !== despues) {
    return {
      tipo: GRAVEDAD[despues] > GRAVEDAD[antes] ? "empeoro" : "mejoro",
      mensaje: `«${titulo}» pasó de ${ESTADOS[antes]} a ${ESTADOS[despues]}.`,
    };
  }
  if (
    (id === "spf" || id === "dmarc") &&
    anterior?.datos.registro !== actual?.datos.registro
  ) {
    return {
      tipo: "cambio",
      mensaje: `Cambió el registro ${id.toUpperCase()}.`,
    };
  }
  if (
    id === "certificado" &&
    anterior?.datos.venceEl !== actual?.datos.venceEl
  ) {
    return {
      tipo: "cambio",
      mensaje: "Cambió la fecha de vencimiento del certificado.",
    };
  }
  if (anterior?.codigo !== actual?.codigo) {
    return { tipo: "cambio", mensaje: `Cambió el resultado de «${titulo}».` };
  }
}

export function compararInformes(anterior: Informe, actual: Informe): Cambio[] {
  const previos = new Map(
    anterior.hallazgos.map((control) => [control.id, control]),
  );
  const recientes = new Map(
    actual.hallazgos.map((control) => [control.id, control]),
  );
  const cambios: Cambio[] = [];

  for (const id of Object.keys(TITULOS) as IdControl[]) {
    const previo = previos.get(id);
    const reciente = recientes.get(id);
    if (!previo && !reciente) continue;
    const cambio = cambioDeControl(id, previo, reciente);
    if (cambio) {
      cambios.push({
        id,
        ...cambio,
        antes: resultado(previo),
        despues: resultado(reciente),
      });
    }
  }
  return cambios;
}
