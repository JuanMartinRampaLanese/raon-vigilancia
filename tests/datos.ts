import type {
  Hallazgo,
  IdControl,
  Informe,
  Estado,
} from "@/lib/chequeo/modelo";
import { TITULOS } from "@/lib/chequeo/textos";
import type { Cliente, Dominio } from "@/lib/modelo";

export const cliente: Cliente = {
  id: "cliente",
  nombre: "Estudio del Río",
  contacto: "Celia Lago",
  emailsAviso: ["celia@estudio.example"],
  whatsappConsentimiento: false,
  activo: true,
  altaEl: "2026-11-01",
};

export const dominio: Dominio = {
  id: "dominio",
  clienteId: cliente.id,
  dominio: "estudio.example",
  activo: true,
  confirmarPendiente: false,
};
export const ahora = "2026-11-01T12:00:00.000Z";

export function control(
  id: IdControl,
  estado: Estado = "bien",
  codigo = `${id}.${estado}`,
  datos: Hallazgo["datos"] = {},
): Hallazgo {
  return {
    id,
    estado,
    codigo,
    titulo: TITULOS[id],
    resumen: "Un resultado de prueba.",
    datos,
    area: ["spf", "dkim", "dmarc"].includes(id) ? "correo" : "web",
  };
}

export function informe(
  hallazgos: Hallazgo[],
  host: string | null = null,
): Informe {
  return {
    version: 1,
    dominio: dominio.dominio,
    dominioMostrado: dominio.dominio,
    fecha: ahora,
    general: "bien",
    correo: { proveedor: "otro", recibeCorreo: true, mx: [] },
    web: { host },
    prioridades: [],
    hallazgos,
    duracionMs: 0,
  };
}
