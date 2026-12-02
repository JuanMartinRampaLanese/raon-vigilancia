import { correoInforme, resumirDominio } from "@/lib/correos";
import { hoy } from "@/lib/fechas";
import { despachar, encolar, type Servicios } from "./envios";
import { plazo } from "./plazo";

export async function mandarInformeCliente(
  servicios: Servicios,
  clienteId: string,
  mesPrevisto?: string,
) {
  const ahora = servicios.reloj.ahora();
  const mes = hoy(ahora).slice(0, 7);
  if (mesPrevisto && mesPrevisto !== mes) return "mes_vencido";
  const limite = plazo(servicios.reloj, 25_000, servicios.signal);
  try {
    const clave = await servicios.almacen.actualizar((datos) => {
      const cliente = datos.clientes.find(
        ({ id, activo }) => id === clienteId && activo,
      );
      if (!cliente) return;
      const dominios = datos.dominios.filter(
        (dominio) => dominio.clienteId === clienteId,
      );
      if (!dominios.length) return;
      const clave = `informe:${clienteId}:${mes}`;
      encolar(datos, {
        cliente,
        clave,
        correo: correoInforme(
          cliente,
          mes,
          dominios.map((dominio) => resumirDominio(datos, dominio, mes)),
          servicios.correo,
        ),
        tipo: "informe_mensual",
        manual: true,
        paraCliente: true,
        ahora: ahora.toISOString(),
      });
      return clave;
    });
    if (!clave) return;
    const despachador = {
      ...servicios,
      almacen: servicios.almacenEnvios ?? servicios.almacen,
    };
    await limite.correr((signal) => despachar(despachador, signal, [clave]));
    return (await despachador.almacen.leer()).envios.find(
      (envio) => envio.clave === clave,
    )?.estado;
  } finally {
    limite.terminar();
  }
}
