import type { DatosAlmacen } from "@/lib/almacen";
import { correoInforme, type ResumenDominio } from "@/lib/correos";
import { horarioCliente, hoy, mesAnterior } from "@/lib/fechas";
import type { Dominio } from "@/lib/modelo";
import { despachar, encolar, envioDisponible, type Servicios } from "./envios";
import { plazo } from "./plazo";

function resumen(
  datos: DatosAlmacen,
  dominio: Dominio,
  mes: string,
  primerInforme: boolean,
): ResumenDominio {
  const enMes = (fecha: string) => hoy(fecha).slice(0, 7) === mes;
  const revisiones = datos.revisiones
    .filter(({ dominioId }) => dominioId === dominio.id)
    .sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
  return {
    dominio,
    ultimo: revisiones.at(-1)?.informe,
    revisiones: revisiones.filter(({ fecha }) => enMes(fecha)),
    alertas: datos.alertas.filter(
      (alerta) =>
        alerta.dominioId === dominio.id &&
        alerta.tipo !== "bienvenida" &&
        ["enviada", "confirmada", "registrada"].includes(alerta.estado) &&
        enMes(
          alerta.tipo === "parecido_nuevo"
            ? alerta.creadaEl
            : (alerta.enviadaEl ?? alerta.creadaEl),
        ),
    ),
    parecidos: datos.parecidos
      .filter(({ dominioId }) => dominioId === dominio.id)
      .map((parecido) => ({
        ...parecido,
        lineaBase:
          primerInforme &&
          parecido.lineaBase &&
          hoy(parecido.detectadoEl).slice(0, 7) <= mes,
        caidoEl:
          parecido.caidoEl && enMes(parecido.caidoEl)
            ? parecido.caidoEl
            : undefined,
      }))
      .filter(({ lineaBase, caidoEl }) => lineaBase || caidoEl),
  };
}

export async function informeMensual(servicios: Servicios) {
  const ahora = servicios.reloj.ahora();
  const fecha = ahora.toISOString();
  const dia = Number(hoy(ahora).slice(-2));
  if (dia > 3 || !horarioCliente(ahora)) return [];
  const mes = mesAnterior(ahora);
  const limite = plazo(servicios.reloj, 25_000);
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
        const primero = !datos.envios.some(
          (envio) =>
            envio.clienteId === cliente.id &&
            envio.tipo === "informe_mensual" &&
            envio.estado === "enviado",
        );
        const dominios = datos.dominios
          .filter(({ clienteId }) => clienteId === cliente.id)
          .map((dominio) => resumen(datos, dominio, mes, primero));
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
    await limite.correr((signal) => despachar(servicios, signal, lote.claves));
    return lote.clientes;
  } finally {
    limite.terminar();
  }
}
