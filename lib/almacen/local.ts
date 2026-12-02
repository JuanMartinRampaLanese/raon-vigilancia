import type { Almacen } from ".";
import type { DemoEstado } from "@/lib/demo/modelo";
import { estadoDemo } from "@/lib/demo/validacion";

export const CLAVE_DEMO = "raon-vigilancia:v1";
type Local = Pick<Storage, "getItem" | "setItem">;

export function almacenLocal(inicial: DemoEstado, local?: () => Local) {
  let estado = structuredClone(inicial);
  try {
    const texto = local?.().getItem(CLAVE_DEMO);
    if (texto) {
      const previo = estadoDemo.safeParse(JSON.parse(texto));
      if (previo.success) estado = previo.data;
    }
  } catch {
    // Si el navegador bloquea localStorage, la demo sigue en memoria.
  }
  function persistir() {
    try {
      local?.().setItem(CLAVE_DEMO, JSON.stringify(estado));
    } catch {
      /* El estado en memoria sigue disponible. */
    }
  }
  function actualizarDemo<T>(cambio: (borrador: DemoEstado) => T): T {
    const borrador = structuredClone(estado);
    const resultado = cambio(borrador);
    if (
      new Set(borrador.datos.envios.map(({ clave }) => clave)).size !==
      borrador.datos.envios.length
    ) {
      throw new Error("La clave de envío ya existe.");
    }
    estado = borrador;
    persistir();
    return structuredClone(resultado);
  }
  persistir();
  const almacen: Almacen = {
    async leer() {
      return structuredClone(estado.datos);
    },
    async actualizar(cambio) {
      return actualizarDemo((borrador) => cambio(borrador.datos));
    },
  };
  return {
    ...almacen,
    actualizarDemo,
    leerDemo: () => structuredClone(estado),
    reiniciar() {
      estado = structuredClone(inicial);
      persistir();
    },
  };
}
