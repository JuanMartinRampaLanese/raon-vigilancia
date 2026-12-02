"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { modoDemo } from "@/lib/demo/modo";
import { contactoDemo, identificador } from "@/lib/demo/validacion";
import { normalizar } from "@/lib/chequeo/dominio";
import { almacenSupabase } from "@/lib/almacen/supabase";
import {
  dbServicio,
  historialDesde,
  serviciosProduccion,
} from "@/lib/produccion/servicios";
import { sesionAdmin } from "@/lib/produccion/sesion";
import { hoy } from "@/lib/fechas";
import { consultaChequeo, revisar } from "@/lib/tareas/revisar";
import { mandarInformeCliente } from "@/lib/tareas/operaciones";
import { registrarCorrida } from "@/lib/tareas/programadas";

const dominiosSchema = z
  .array(z.string().trim().min(1).max(320))
  .min(1)
  .max(20);
const accion = z.discriminatedUnion("tipo", [
  z.object({
    tipo: z.literal("alta"),
    contacto: contactoDemo,
    dominios: dominiosSchema,
  }),
  z.object({
    tipo: z.literal("editar"),
    id: identificador,
    contacto: contactoDemo,
  }),
  z.object({
    tipo: z.literal("baja"),
    id: identificador,
    confirmacion: z.string().max(120),
  }),
  z.object({
    tipo: z.literal("pausa"),
    id: identificador,
    activo: z.boolean(),
  }),
  z.object({
    tipo: z.literal("parecido"),
    id: identificador,
    estado: z.enum(["propio", "ignorado"]),
  }),
  z.object({ tipo: z.literal("resolver"), id: identificador }),
  z.object({ tipo: z.literal("revisar"), id: identificador }),
  z.object({
    tipo: z.literal("informe"),
    id: identificador,
    mes: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  }),
]);

type Resultado = { id?: string; mensaje?: string; error?: string };

export async function ejecutarProduccion(entrada: unknown): Promise<Resultado> {
  const parseado = accion.safeParse(entrada);
  if (!parseado.success)
    return { error: "Revisá los datos e intentalo de nuevo." };
  if (modoDemo() || !(await sesionAdmin()))
    return { error: "Entrá con una cuenta administradora." };
  const operacion = parseado.data;
  const ahora = new Date();
  try {
    let resultado: Resultado;
    const almacen = almacenSupabase(dbServicio().rpc);
    if (operacion.tipo === "alta") {
      const cliente = {
        ...operacion.contacto,
        id: crypto.randomUUID(),
        altaEl: hoy(ahora),
        activo: true,
      };
      const dominios = new Set<string>();
      for (const texto of operacion.dominios) {
        const dominio = normalizar(texto);
        if (!dominio.ok) return { error: dominio.error.mensaje };
        if (dominios.has(dominio.valor.dominio))
          return { error: "Ingresá cada dominio una sola vez." };
        dominios.add(dominio.valor.dominio);
      }
      const nuevos = [...dominios].map((dominio) => ({
        id: crypto.randomUUID(),
        dominio,
        clienteId: cliente.id,
        activo: true,
        confirmarPendiente: false,
      }));
      resultado = await almacen.actualizar((datos) => {
        if (datos.dominios.some(({ dominio }) => dominios.has(dominio)))
          return { error: "Uno de los dominios ya pertenece a un cliente." };
        datos.clientes.push(cliente);
        datos.dominios.push(...nuevos);
        return { id: cliente.id };
      });
    } else if (operacion.tipo === "revisar") {
      const dominio = (await almacen.leer()).dominios.find(
        ({ id }) => id === operacion.id,
      );
      if (!dominio?.activo)
        return { error: "El dominio no está en vigilancia." };
      const servicios = serviciosProduccion(
        { cliente: dominio.clienteId },
        AbortSignal.timeout(25_000),
      );
      let revisado = false;
      const terminada = await registrarCorrida(
        "revisar",
        async () => {
          const corrida = await revisar({
            ...servicios,
            consultar: consultaChequeo(),
            dominioId: dominio.id,
          });
          revisado = corrida.revisados.includes(dominio.id);
          return {
            dominios: corrida.revisados.length,
            errores: corrida.fallos,
          };
        },
        undefined,
        undefined,
        "manual",
      );
      resultado = !terminada
        ? { error: "La corrida registró un error. Probá de nuevo más tarde." }
        : revisado
          ? { mensaje: "Registramos la revisión." }
          : {
              mensaje:
                "Esta corrida no generó una revisión. Si hay una confirmación pendiente, esperá al menos 30 minutos.",
            };
    } else if (operacion.tipo === "informe") {
      const servicios = serviciosProduccion(
        { cliente: operacion.id, desde: historialDesde(ahora) },
        AbortSignal.timeout(25_000),
      );
      const estado = await mandarInformeCliente(
        servicios,
        operacion.id,
        operacion.mes,
      );
      if (estado === "mes_vencido")
        return {
          error: "Cambió el mes en Montevideo. Volvé a abrir la vista previa.",
        };
      resultado =
        estado === "enviado"
          ? { mensaje: "El informe quedó enviado." }
          : estado === "en_espera"
            ? { mensaje: "El informe quedó en espera del horario de envío." }
            : estado === "fallido"
              ? {
                  error:
                    "El envío del informe quedó fallido. Revisá el aviso a RAON.",
                }
              : estado
                ? { mensaje: "El informe quedó en la cola de envíos." }
                : {
                    error:
                      "El cliente no tiene dominios habilitados para el informe.",
                  };
    } else {
      resultado = await almacen.actualizar((datos) => {
        const { id } = operacion;
        if (operacion.tipo === "pausa") {
          const dominio = datos.dominios.find((dominio) => dominio.id === id);
          if (!dominio) return { error: "No encontramos ese dominio." };
          dominio.activo = operacion.activo;
        } else if (operacion.tipo === "parecido") {
          const parecido = datos.parecidos.find(
            (parecido) => parecido.id === id,
          );
          if (!parecido)
            return { error: "No encontramos ese dominio parecido." };
          parecido.estado = operacion.estado;
        } else if (operacion.tipo === "resolver") {
          const alerta = datos.alertas.find(
            (alerta) => alerta.id === id && alerta.destino === "raon",
          );
          if (!alerta) return { error: "No encontramos ese aviso de RAON." };
          alerta.resuelta = true;
        } else {
          const cliente = datos.clientes.find((cliente) => cliente.id === id);
          if (!cliente) return { error: "No encontramos ese cliente." };
          if (operacion.tipo === "baja") {
            if (cliente.nombre !== operacion.confirmacion)
              return { error: "El nombre escrito no coincide." };
            // La base elimina los registros dependientes dentro de la misma transacción.
            datos.clientes = datos.clientes.filter((valor) => valor.id !== id);
          } else {
            Object.assign(cliente, operacion.contacto);
          }
        }
        return { id };
      });
    }
    revalidatePath("/", "layout");
    return resultado;
  } catch {
    return { error: "No pudimos completar la operación. Probá de nuevo." };
  }
}
