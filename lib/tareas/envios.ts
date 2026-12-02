import type { Almacen, DatosAlmacen, EnvioPendiente } from "@/lib/almacen";
import {
  avisoRaon,
  avisoEnvioFallido,
  bienvenida,
  correoAlertas,
  type ConfigCorreo,
  type Correo,
  type DetalleAlerta,
} from "@/lib/correos";
import { horarioCliente } from "@/lib/fechas";
import type { Cliente, Envio } from "@/lib/modelo";
import type { Reloj } from "./plazo";

const VENCE_INTENTO_MS = 10 * 60_000;
const MAX_ERRORES = 5;
const PREFIJO_AVISO_FALLIDO = "fallido:";

export function envioDisponible(envio: Envio, ahora: Date) {
  if (envio.estado === "en_espera" || envio.estado === "error") return true;
  return (
    envio.estado === "enviando" &&
    ahora.getTime() - Date.parse(envio.ultimoIntentoEl ?? envio.creadoEl) >=
      VENCE_INTENTO_MS
  );
}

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
  { almacen, canal, reloj, correo }: Servicios,
  signal: AbortSignal,
  informes?: readonly string[],
) {
  const inicio = reloj.ahora();
  const claves = informes
    ? [...informes]
    : (await almacen.leer()).envios
        .filter(
          (envio) =>
            envio.tipo !== "informe_mensual" && envioDisponible(envio, inicio),
        )
        .map(({ clave }) => clave);
  for (const clave of claves) {
    if (signal.aborted) break;
    const envio = await almacen.actualizar((datos) => {
      const actual = datos.envios.find((envio) => envio.clave === clave);
      const ahora = reloj.ahora();
      if (!actual || signal.aborted || !envioDisponible(actual, ahora)) return;
      if (
        !datos.clientes.some(
          (cliente) => cliente.id === actual.clienteId && cliente.activo,
        )
      )
        return;
      if (actual.paraCliente && !horarioCliente(ahora)) return;
      actual.estado = "enviando";
      actual.ultimoIntentoEl = ahora.toISOString();
      return actual;
    });
    if (!envio) continue;

    let resultado: { ok: true; id?: string } | { ok: false };
    try {
      resultado = { ok: true, id: await entregar(canal, envio, signal) };
    } catch {
      // El proveedor pudo haber recibido el pedido antes del corte.
      if (signal.aborted) break;
      resultado = { ok: false };
    }
    const aviso = await almacen.actualizar((datos) => {
      const actual = datos.envios.find((envio) => envio.clave === clave);
      // Una respuesta tardía no modifica la reserva de otro intento.
      if (
        actual?.estado !== "enviando" ||
        actual.ultimoIntentoEl !== envio.ultimoIntentoEl
      )
        return;
      const ahora = reloj.ahora().toISOString();
      if (resultado.ok) {
        actual.estado = "enviado";
        actual.idProveedor = resultado.id;
        actual.erroresSeguidos = 0;
        delete actual.error;
        for (const alerta of datos.alertas) {
          if (!actual.alertas.includes(alerta.id)) continue;
          alerta.estado = "enviada";
          alerta.enviadaEl = ahora;
        }
        return;
      }

      actual.erroresSeguidos = (actual.erroresSeguidos ?? 0) + 1;
      actual.estado =
        actual.erroresSeguidos >= MAX_ERRORES ? "fallido" : "error";
      actual.error = "El canal de correo informó un error.";
      // El aviso también tiene reintentos, pero su falla no genera otro aviso.
      if (
        actual.estado !== "fallido" ||
        clave.startsWith(PREFIJO_AVISO_FALLIDO)
      )
        return;
      const cliente = datos.clientes.find(({ id }) => id === actual.clienteId);
      if (!cliente) return;
      const claveAviso = PREFIJO_AVISO_FALLIDO + clave;
      encolar(datos, {
        clave: claveAviso,
        cliente,
        tipo: "aviso_raon",
        correo: avisoEnvioFallido(cliente, clave, correo),
        ahora,
        paraCliente: false,
      });
      return claveAviso;
    });
    if (aviso && !claves.includes(aviso)) claves.push(aviso);
  }
}
