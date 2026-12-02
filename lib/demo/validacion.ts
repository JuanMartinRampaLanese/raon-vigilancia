import { z } from "zod";
import { sumarDias } from "@/lib/fechas";
import type { DemoEstado } from "./modelo";

const texto = z.string();
export const identificador = texto.min(1).max(180);
export const fecha = z.iso.date();
export const instante = z.iso.datetime({ offset: true });
const estado = z.enum(["bien", "revisar", "riesgo", "sin_datos"]);
const idControl = z.enum([
  "spf",
  "dkim",
  "dmarc",
  "https",
  "certificado",
  "encabezados",
  "servidor",
]);
const hallazgo = z.object({
  id: idControl,
  area: z.enum(["correo", "web"]),
  estado,
  codigo: texto,
  titulo: texto,
  resumen: texto,
  queHacer: texto.optional(),
  detalle: texto.optional(),
  registroSugerido: z
    .object({ tipo: z.literal("TXT"), nombre: texto, valor: texto })
    .optional(),
  datos: z.record(texto, z.union([texto, z.number(), z.boolean(), z.null()])),
});
const general = z.enum(["bien", "revisar", "riesgo"]);
const informe = z.object({
  version: z.literal(1),
  dominio: texto,
  dominioMostrado: texto,
  fecha: instante,
  general,
  correo: z.object({
    proveedor: z.enum([
      "google",
      "microsoft",
      "zoho",
      "cloudflare",
      "otro",
      "ninguno",
      "desconocido",
    ]),
    recibeCorreo: z.boolean(),
    mx: z.array(texto),
  }),
  web: z.object({ host: texto.nullable(), nota: texto.optional() }),
  hallazgos: z.array(hallazgo),
  prioridades: z.array(idControl),
  duracionMs: z.number(),
});
export const contactoDemo = z.object({
  nombre: texto.trim().min(1, "Escribí el nombre del cliente.").max(120),
  contacto: texto.trim().min(1, "Escribí el nombre de contacto.").max(120),
  emailsAviso: z
    .array(z.email("Revisá la dirección de correo."))
    .min(1, "Agregá al menos un mail.")
    .max(3, "Agregá hasta tres mails.")
    .refine(
      (valores) => new Set(valores).size === valores.length,
      "No repitas mails.",
    ),
  telefono: texto.trim().max(35).optional(),
  whatsappConsentimiento: z.boolean(),
});
const cliente = contactoDemo.extend({
  id: identificador,
  activo: z.boolean(),
  altaEl: fecha,
  notas: texto.optional(),
});
const dominio = z.object({
  id: identificador,
  dominio: texto,
  clienteId: identificador,
  activo: z.boolean(),
  confirmarPendiente: z.boolean(),
  selectorDkim: texto.optional(),
  ultimaRevisionEl: instante.optional(),
  referencia: informe.optional(),
  parecidosRevisadosEl: instante.optional(),
});
const revision = z.object({
  id: identificador,
  dominioId: identificador,
  fecha: instante,
  general: estado,
  informe,
});
const lado = z.object({ estado, codigo: texto }).optional();
const alerta = z.object({
  id: identificador,
  dominioId: identificador,
  revisionId: identificador.optional(),
  control: idControl.optional(),
  antes: lado,
  despues: lado,
  parecido: texto.optional(),
  tipo: z.enum([
    "empeoro",
    "cambio",
    "mejoro",
    "renovado",
    "parecido_nuevo",
    "bienvenida",
  ]),
  mensaje: texto,
  destino: z.enum(["cliente", "raon", "informe"]),
  estado: z.enum([
    "pendiente",
    "confirmada",
    "descartada",
    "enviada",
    "registrada",
  ]),
  creadaEl: instante,
  enviadaEl: instante.optional(),
  resuelta: z.boolean().optional(),
});
const parecido = z.object({
  id: identificador,
  dominioId: identificador,
  candidato: texto,
  tecnica: texto,
  tieneWeb: z.boolean(),
  tieneMx: z.boolean(),
  riesgo: z.enum(["alto", "medio", "bajo"]),
  detectadoEl: instante,
  ultimoVistoEl: instante,
  estado: z.enum(["activo", "caido", "propio", "ignorado"]),
  lineaBase: z.boolean().optional(),
  caidoEl: instante.optional(),
});
const envio = z.object({
  id: identificador,
  clienteId: identificador.optional(),
  clave: texto,
  tipo: z.enum(["alerta", "aviso_raon", "bienvenida", "informe_mensual"]),
  canal: z.enum(["email", "whatsapp"]),
  para: z.array(z.email()),
  asunto: texto,
  estado: z.enum(["enviando", "enviado", "error", "en_espera", "fallido"]),
  creadoEl: instante,
  ultimoIntentoEl: instante.optional(),
  primerIntentoEl: instante.optional(),
  erroresSeguidos: z.number().int().nonnegative().optional(),
  error: texto.optional(),
  idProveedor: texto.optional(),
  paraCliente: z.boolean(),
  manual: z.boolean().optional(),
  alertas: z.array(identificador),
  correo: z.object({
    desde: texto,
    responderA: texto,
    para: z.array(z.email()),
    cco: z.array(z.email()),
    asunto: texto,
    texto,
    html: texto,
  }),
});
const cambios = z.object({
  dominios: z.array(dominio),
  revisiones: z.array(revision),
  alertas: z.array(alerta),
  parecidos: z.array(parecido),
  envios: z.array(envio),
});
const corrida = z.object({
  fecha: instante,
  dominios: z.number().int().nonnegative(),
  errores: z.number().int().nonnegative(),
});
const corridas = z.object({
  revisar: corrida.optional(),
  parecidos: corrida.optional(),
  informe: corrida.optional(),
});
export const datosAlmacenSchema = cambios
  .extend({
    clientes: z.array(cliente),
    intentosRevision: z.record(
      texto,
      z.object({
        fallos: z.number().int().nonnegative(),
        inexistente: z.boolean(),
        ultimaCorridaEl: instante,
      }),
    ),
    progresoParecidos: z.record(
      texto,
      z.object({
        resueltos: z.array(texto),
        ultimaCorridaEl: instante,
        interrumpido: z.boolean(),
      }),
    ),
  })
  .refine((datos) => {
    const clientes = new Set(datos.clientes.map(({ id }) => id));
    const dominios = new Set(datos.dominios.map(({ id }) => id));
    return (
      [
        datos.clientes,
        datos.dominios,
        datos.alertas,
        datos.revisiones,
        datos.envios,
        datos.parecidos,
      ].every(
        (lista) => new Set(lista.map(({ id }) => id)).size === lista.length,
      ) &&
      new Set(datos.envios.map(({ clave }) => clave)).size ===
        datos.envios.length &&
      new Set(datos.dominios.map(({ dominio }) => dominio)).size ===
        datos.dominios.length &&
      datos.dominios.every(({ clienteId }) => clientes.has(clienteId)) &&
      [datos.revisiones, datos.alertas, datos.parecidos].every((lista) =>
        lista.every(({ dominioId }) => dominios.has(dominioId)),
      ) &&
      datos.envios.every(
        ({ clienteId }) => !clienteId || clientes.has(clienteId),
      )
    );
  });
export const estadoDemo = z
  .object({
    versionEscenario: z.literal(2),
    fecha,
    paso: z.number().int().nonnegative(),
    datos: datosAlmacenSchema,
    resueltas: z.array(identificador),
    corridas,
    avances: z
      .array(
        z.object({ fecha, cambios, nuevosCorreos: z.array(texto), corridas }),
      )
      .min(1)
      .max(31),
  })
  .refine(
    ({ paso, fecha, avances }) =>
      avances.length > 0 &&
      fecha ===
        (paso ? avances[paso - 1]?.fecha : sumarDias(avances[0].fecha, -1)),
  ) satisfies z.ZodType<DemoEstado>;
