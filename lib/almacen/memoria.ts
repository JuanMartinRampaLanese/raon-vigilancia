import type { Almacen, DatosAlmacen } from ".";

export function almacenMemoria(inicial: Partial<DatosAlmacen> = {}): Almacen {
  let datos: DatosAlmacen = structuredClone({
    clientes: [],
    dominios: [],
    revisiones: [],
    alertas: [],
    parecidos: [],
    envios: [],
    intentosRevision: {},
    progresoParecidos: {},
    ...inicial,
  });
  return {
    async leer() {
      return structuredClone(datos);
    },
    async actualizar(cambio) {
      const borrador = structuredClone(datos);
      const resultado = cambio(borrador);
      if (
        new Set(borrador.envios.map(({ clave }) => clave)).size !==
        borrador.envios.length
      ) {
        throw new Error("La clave de envío ya existe.");
      }
      datos = borrador;
      return structuredClone(resultado);
    },
  };
}
