import type { Almacen, DatosAlmacen, EnvioPendiente } from "@/lib/almacen";
import {
  avisoRaon,
  bienvenida,
  correoAlertas,
  type ConfigCorreo,
  type Correo,
  type DetalleAlerta,
} from "@/lib/correos";
import { horarioCliente } from "@/lib/fechas";
import type { Cliente } from "@/lib/modelo";
import type { Reloj } from "./plazo";

export interface CanalCorreo {
  // El canal usa la misma clave al reintentar una entrega cuyo resultado quedó incierto.
  enviar(
    correo: Correo,
    clave: string,
    signal: AbortSignal,
  ): Promise<string | undefined>;
}

export interface Servicios {
  almacen: Almacen;
  reloj: Reloj;
  canal: CanalCorreo;
  correo: ConfigCorreo;
}

export function encolar(
  datos: DatosAlmacen,
  entrada: {
    clave: string;
    cliente: Cliente;
    tipo: EnvioPendiente["tipo"];
    correo: Correo;
    ahora: string;
    alertas?: string[];
    paraCliente: boolean;
  },
) {
  if (datos.envios.some(({ clave }) => clave === entrada.clave)) return;
  datos.envios.push({
    id: entrada.clave,
    clienteId: entrada.cliente.id,
    clave: entrada.clave,
    tipo: entrada.tipo,
    canal: "email",
    para: entrada.correo.para,
    asunto: entrada.correo.asunto,
    correo: entrada.correo,
    alertas: entrada.alertas ?? [],
    paraCliente: entrada.paraCliente,
    estado: "en_espera",
    creadoEl: entrada.ahora,
  });
}

export async function encolarAlertas({ almacen, correo, reloj }: Servicios) {
  await almacen.actualizar((datos) => {
    const ahora = reloj.ahora().toISOString();
    const asociadas = new Set(datos.envios.flatMap(({ alertas }) => alertas));
    const grupos = new Map<string, DetalleAlerta[]>();
    const clientes = new Map(
      datos.clientes
        .filter(({ activo }) => activo)
        .map((cliente) => [cliente.id, cliente]),
    );
    const dominios = new Map(
      datos.dominios
        .filter(({ activo }) => activo)
        .map((dominio) => [dominio.id, dominio]),
    );
    for (const alerta of datos.alertas) {
      if (
        alerta.estado !== "confirmada" ||
        alerta.destino === "informe" ||
        asociadas.has(alerta.id)
      )
        continue;
      const dominio = dominios.get(alerta.dominioId);
      const cliente = dominio && clientes.get(dominio.clienteId);
      if (!dominio || !cliente) continue;
      const informe =
        datos.revisiones.find(({ id }) => id === alerta.revisionId)?.informe ??
        dominio.referencia;
      const detalle = { alerta, dominio, informe };
      const entrada = { cliente, ahora, alertas: [alerta.id] };
      if (alerta.tipo === "bienvenida") {
        encolar(datos, {
          ...entrada,
          clave: `bienvenida:${dominio.id}`,
          tipo: "bienvenida",
          paraCliente: true,
          correo: bienvenida(cliente, detalle, correo),
        });
      } else if (alerta.destino === "raon") {
        encolar(datos, {
          ...entrada,
          clave: `alerta:${alerta.id}`,
          tipo: "aviso_raon",
          paraCliente: false,
          correo: avisoRaon(cliente, detalle, correo),
        });
      } else {
        const grupo = grupos.get(cliente.id) ?? [];
        grupo.push(detalle);
        grupos.set(cliente.id, grupo);
      }
    }
    for (const [clienteId, detalles] of grupos) {
      const cliente = clientes.get(clienteId);
      if (!cliente) continue;
      encolar(datos, {
        clave: `alerta:${detalles[0].alerta.id}`,
        cliente,
        ahora,
        tipo: "alerta",
        paraCliente: true,
        alertas: detalles.map(({ alerta }) => alerta.id),
        correo: correoAlertas(cliente, detalles, correo),
      });
    }
  });
}

async function entregar(
  canal: CanalCorreo,
  envio: EnvioPendiente,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  let alAbortar: (() => void) | undefined;
  const vencido = new Promise<never>((_, rechazar) => {
    alAbortar = () => rechazar(signal.reason);
    signal.addEventListener("abort", alAbortar, { once: true });
  });
  try {
    return await Promise.race([
      canal.enviar(envio.correo, envio.clave, signal),
      vencido,
    ]);
  } finally {
    if (alAbortar) signal.removeEventListener("abort", alAbortar);
  }
}

export async function despachar(
  { almacen, canal, reloj }: Servicios,
  signal: AbortSignal,
  informes?: readonly string[],
) {
  const { envios } = await almacen.leer();
  for (const envio of envios) {
    if (signal.aborted) break;
    if (
      informes
        ? !informes.includes(envio.clave)
        : envio.tipo === "informe_mensual"
    )
      continue;
    if (envio.estado !== "en_espera" && envio.estado !== "error") continue;
    const reservado = await almacen.actualizar((datos) => {
      const actual = datos.envios.find(({ clave }) => clave === envio.clave);
      if (
        !actual ||
        signal.aborted ||
        (actual.estado !== "en_espera" && actual.estado !== "error")
      )
        return false;
      if (
        !datos.clientes.some(
          (cliente) => cliente.id === actual.clienteId && cliente.activo,
        )
      )
        return false;
      if (actual.paraCliente && !horarioCliente(reloj.ahora())) return false;
      actual.estado = "enviando";
      return true;
    });
    if (!reservado) continue;
    try {
      const id = await entregar(canal, envio, signal);
      await almacen.actualizar((datos) => {
        const actual = datos.envios.find(({ clave }) => clave === envio.clave);
        if (!actual) return;
        actual.estado = "enviado";
        actual.idProveedor = id;
        delete actual.error;
        const ahora = reloj.ahora().toISOString();
        for (const alerta of datos.alertas) {
          if (!actual.alertas.includes(alerta.id)) continue;
          alerta.estado = "enviada";
          alerta.enviadaEl = ahora;
        }
      });
    } catch {
      await almacen.actualizar((datos) => {
        const actual = datos.envios.find(({ clave }) => clave === envio.clave);
        if (!actual) return;
        actual.estado = "error";
        actual.error = "El canal de correo informó un error.";
      });
    }
  }
}
