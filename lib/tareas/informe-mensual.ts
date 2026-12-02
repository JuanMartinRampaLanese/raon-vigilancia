import { correoInforme, resumirDominio } from "@/lib/correos";
import { horarioCliente, hoy, mesAnterior } from "@/lib/fechas";
import { despachar, encolar, envioDisponible, type Servicios } from "./envios";
import { plazo } from "./plazo";

export async function informeMensual(
  servicios: Servicios,
  registrarLote?: (claves: readonly string[]) => void,
) {
  const ahora = servicios.reloj.ahora();
  const fecha = ahora.toISOString();
  const dia = Number(hoy(ahora).slice(-2));
  if (dia > 3 || !horarioCliente(ahora)) return [];
  const mes = mesAnterior(ahora);
  const limite = plazo(servicios.reloj, 25_000, servicios.signal);
  try {
    const lote = await servicios.almacen.actualizar((datos) => {
      const activos = new Set(
        datos.clientes.filter(({ activo }) => activo).map(({ id }) => id),
      );
      const pendientes = datos.envios
        .filter(
          (envio) =>
            envio.tipo === "informe_mensual" &&
            envio.clienteId &&
            activos.has(envio.clienteId) &&
            envio.clave === `informe:${envio.clienteId}:${mes}` &&
            envioDisponible(envio, ahora),
        )
        .slice(0, 5);
      const claves = new Set(datos.envios.map(({ clave }) => clave));
      const clientes = datos.clientes
        .filter(
          (cliente) =>
            cliente.activo &&
            cliente.altaEl.slice(0, 7) <= mes &&
            !claves.has(`informe:${cliente.id}:${mes}`),
        )
        .slice(0, 5 - pendientes.length);
      for (const cliente of clientes) {
        const dominios = datos.dominios
          .filter(({ clienteId }) => clienteId === cliente.id)
          .map((dominio) => resumirDominio(datos, dominio, mes));
        encolar(datos, {
          clave: `informe:${cliente.id}:${mes}`,
          cliente,
          tipo: "informe_mensual",
          paraCliente: true,
          correo: correoInforme(cliente, mes, dominios, servicios.correo),
          ahora: fecha,
        });
      }
      return {
        clientes: clientes.map(({ id }) => id),
        claves: [
          ...pendientes.map(({ clave }) => clave),
          ...clientes.map(({ id }) => `informe:${id}:${mes}`),
        ],
      };
    });
    const despachador = {
      ...servicios,
      almacen: servicios.almacenEnvios ?? servicios.almacen,
    };
    registrarLote?.(lote.claves);
    await limite.correr((signal) =>
      despachar(despachador, signal, lote.claves),
    );
    return lote.clientes;
  } finally {
    limite.terminar();
  }
}
