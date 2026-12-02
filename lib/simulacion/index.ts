import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { z } from "zod";
import { almacenMemoria } from "@/lib/almacen/memoria";
import { armarInforme, ErrorInforme } from "@/lib/chequeo/informe";
import type { DatosCrudos } from "@/lib/chequeo/modelo";
import type { Correo } from "@/lib/correos";
import { hora as horaMontevideo, hoy } from "@/lib/fechas";
import { informeMensual } from "@/lib/tareas/informe-mensual";
import { parecidos } from "@/lib/tareas/parecidos";
import { revisar } from "@/lib/tareas/revisar";
import type { Servicios } from "@/lib/tareas/envios";

const dominioEjemplo = z
  .string()
  .regex(/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+example$/);
const id = z.string().regex(/^[a-z0-9-]+$/);
const dia = z.number().int().min(1).max(31);
const hora = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const parche = z.record(z.string(), z.unknown());
const datosIniciales = z.object({
  clientes: z.array(
    z.object({
      id,
      nombre: z.string(),
      contacto: z.string(),
      emailsAviso: z
        .array(z.email().refine((email) => email.endsWith(".example")))
        .min(1)
        .max(3),
      whatsappConsentimiento: z.literal(false),
      activo: z.boolean(),
      altaEl: z.iso.date(),
    }),
  ),
  dominios: z.array(
    z.object({
      id,
      clienteId: id,
      dominio: dominioEjemplo,
      activo: z.boolean(),
      confirmarPendiente: z.literal(false),
    }),
  ),
});
const escenarioSchema = z.object({
  inicio: z.iso.date(),
  dias: dia,
  base: z.string().regex(/^[a-z0-9-]+\.json$/),
  cambios: z.array(
    z.object({ dia, hasta: dia.optional(), dominio: id, datos: parche }),
  ),
  corridas: z.array(z.object({ dia, hora })),
  horaDiaria: z.record(z.string().regex(/^\d{1,2}$/), hora),
  cambiosPorCorrida: z.array(
    z.object({ dia, hora, dominio: id, datos: parche }),
  ),
  corridasParecidos: z.array(dia),
  dns: z.array(
    z.object({
      candidato: dominioEjemplo,
      desde: dia,
      hasta: dia.optional(),
      mx: z.boolean().optional(),
      propioDesde: dia.optional(),
    }),
  ),
});

const texto = z.string();
const fechaIso = z.iso.datetime({ offset: true });
const resultado = <T extends z.ZodType>(valor: T) =>
  z.discriminatedUnion("ok", [
    z.object({ ok: z.literal(true), valor }),
    z.object({ ok: z.literal(false), motivo: z.enum(["timeout", "error"]) }),
  ]);
const txt = resultado(z.array(texto));
const respuesta = resultado(
  z.object({
    url: z.url(),
    estado: z.number(),
    redirecciones: z.array(z.url()),
    urlFinal: z.url(),
    encabezados: z.record(texto, texto),
  }),
);
const datosCrudos: z.ZodType<DatosCrudos> = z.object({
  dominio: dominioEjemplo,
  organizacional: dominioEjemplo,
  mx: resultado(z.array(z.object({ prioridad: z.number(), host: texto }))),
  txtRaiz: txt,
  txtIncluidos: z.record(texto, txt),
  dmarc: txt,
  dmarcDe: texto,
  dkim: z.record(texto, txt),
  web: z.object({
    host: dominioEjemplo.nullable(),
    https: respuesta.nullable(),
    http: respuesta.nullable(),
    certificado: resultado(
      z.object({
        valido: z.boolean(),
        error: texto.optional(),
        emisor: texto,
        venceEl: fechaIso,
        nombres: z.array(texto),
        protocolo: texto,
      }),
    ).nullable(),
  }),
});

async function json(ruta: string): Promise<unknown> {
  return JSON.parse(await readFile(ruta, "utf8"));
}

function objeto(valor: unknown): valor is Record<string, unknown> {
  return valor !== null && typeof valor === "object" && !Array.isArray(valor);
}

function fusionar(base: unknown, cambios: unknown): unknown {
  if (!objeto(base) || !objeto(cambios)) return cambios;
  if ("ok" in cambios && base.ok !== cambios.ok) return cambios;
  return {
    ...base,
    ...Object.fromEntries(
      Object.entries(cambios).map(([clave, valor]) => [
        clave,
        fusionar(Object.hasOwn(base, clave) ? base[clave] : undefined, valor),
      ]),
    ),
  };
}

function instante(fecha: Date, horaLocal: string) {
  // La fecha y hora de entrada son de Montevideo. Se obtiene el desplazamiento de esa fecha.
  const local = new Date(
    fecha.toISOString().slice(0, 10) + "T" + horaLocal + ":00Z",
  );
  const zona =
    new Intl.DateTimeFormat("en", {
      timeZone: "America/Montevideo",
      timeZoneName: "longOffset",
    })
      .formatToParts(local)
      .find(({ type }) => type === "timeZoneName")
      ?.value.slice(3) || "+00:00";
  return new Date(local.toISOString().slice(0, 19) + zona);
}

export async function simularEscenario(ruta: string) {
  const escenario = escenarioSchema.parse(await json(ruta));
  const raiz = resolve(dirname(ruta), "..");
  const inicial = datosIniciales.parse(
    await json(resolve(raiz, "clientes.json")),
  );
  const base = datosCrudos.parse(
    await json(resolve(raiz, "dominios", escenario.base)),
  );
  const almacen = almacenMemoria(inicial);
  let ahora = new Date(escenario.inicio + "T12:00:00Z");
  const correos: { fecha: string; clave: string; correo: Correo }[] = [];
  const servicios: Servicios = {
    almacen,
    reloj: { ahora: () => ahora, esperar: () => () => {} },
    canal: {
      async enviar(correo, clave) {
        correos.push({ fecha: ahora.toISOString(), clave, correo });
        return clave;
      },
    },
    correo: {
      desde: "vigilancia@raon.example",
      raon: "contacto@raon.example",
      chequeoUrl: "https://chequeo.example",
    },
  };
  const dias = [];
  const fechas = new Date(escenario.inicio + "T12:00:00Z");
  for (let dia = 1; dia <= escenario.dias; dia++) {
    const inicio = await almacen.leer();
    const correosAntes = correos.length;
    const horas = new Set([
      escenario.horaDiaria[dia] ?? "09:00",
      ...escenario.corridas
        .filter((corrida) => corrida.dia === dia)
        .map(({ hora }) => hora),
      ...(escenario.corridasParecidos.includes(dia) ? ["11:00"] : []),
    ]);
    const cambios = escenario.cambios.filter(
      (cambio) => cambio.dia <= dia && (cambio.hasta ?? escenario.dias) >= dia,
    );
    await almacen.actualizar(({ parecidos }) => {
      for (const parecido of parecidos) {
        if (
          escenario.dns.some(
            (dato) =>
              dato.candidato === parecido.candidato && dato.propioDesde === dia,
          )
        )
          parecido.estado = "propio";
      }
    });
    for (const horaLocal of [...horas].sort()) {
      ahora = instante(fechas, horaLocal);
      if (horaLocal === "11:00" && escenario.corridasParecidos.includes(dia)) {
        const registro = (candidato: string) =>
          escenario.dns.find(
            (dato) =>
              dato.candidato === candidato &&
              dato.desde <= dia &&
              (dato.hasta ?? escenario.dias) >= dia,
          );
        await parecidos({
          ...servicios,
          dns: () => ({
            ns: async (candidato) =>
              registro(candidato) ? ["ns1.raon.example"] : [],
            a: async () => [],
            aaaa: async () => [],
            mx: async (candidato) =>
              registro(candidato)?.mx ? [{ exchange: "mx.raon.example" }] : [],
          }),
        });
        continue;
      }
      const puntuales = escenario.cambiosPorCorrida.filter(
        (cambio) => cambio.dia === dia && cambio.hora === horaLocal,
      );
      await revisar({
        ...servicios,
        maxDominios: 6,
        async consultar(dominio, fecha) {
          // El motor normaliza dominios públicos. El simulador solo admite el sufijo reservado .example.
          const crudos = JSON.parse(
            JSON.stringify(base).replaceAll(base.dominio, dominio.dominio),
          ) as unknown;
          const editados = [...cambios, ...puntuales]
            .filter((cambio) => cambio.dominio === dominio.id)
            .reduce<unknown>(
              (datos, cambio) => fusionar(datos, cambio.datos),
              crudos,
            );
          try {
            const datos = datosCrudos.parse(editados);
            return {
              tipo: "informe",
              informe: armarInforme(
                datos,
                {
                  dominio: dominio.dominio,
                  dominioMostrado: dominio.dominio,
                  organizacional: dominio.dominio,
                },
                fecha,
                0,
              ),
            };
          } catch (error) {
            if (error instanceof ErrorInforme) return { tipo: "no_se_pudo" };
            throw error;
          }
        },
      }).then(({ errores }) => {
        if (errores.length)
          throw new Error(
            `Datos de simulación inválidos en el día ${dia}: ${errores.join(", ")}`,
          );
      });
    }
    const fin = await almacen.leer();
    const etiqueta = (alerta: (typeof fin.alertas)[number]) =>
      [alerta.dominioId, alerta.tipo, alerta.control ?? alerta.parecido]
        .filter(Boolean)
        .join(":");
    const previas = new Map(
      inicio.alertas.map((alerta) => [alerta.id, alerta.estado]),
    );
    const nuevos = fin.alertas.filter((alerta) => !previas.has(alerta.id));
    const fechaDia = hoy(ahora);
    const revisionesDelDia = new Set(
      fin.revisiones
        .filter((revision) => hoy(revision.fecha) === fechaDia)
        .map(({ id }) => id),
    );
    const envios = correos.slice(correosAntes);
    dias.push({
      dia,
      fecha: hoy(ahora),
      creadas: nuevos.map(etiqueta),
      confirmadas: fin.alertas
        .filter(
          (alerta) =>
            alerta.tipo === "empeoro" &&
            (alerta.estado === "confirmada" || alerta.estado === "enviada") &&
            alerta.revisionId &&
            revisionesDelDia.has(alerta.revisionId),
        )
        .map(etiqueta),
      descartadas: fin.alertas
        .filter(
          (alerta) =>
            alerta.estado === "descartada" &&
            previas.get(alerta.id) !== "descartada",
        )
        .map(etiqueta),
      correos: envios.map(({ clave, correo, fecha }) => {
        const envio = fin.envios.find((envio) => envio.clave === clave);
        return {
          tipo: envio?.tipo,
          cliente: envio?.clienteId,
          para: correo.para,
          alertas: fin.alertas
            .filter((alerta) => envio?.alertas.includes(alerta.id))
            .map(etiqueta),
          hora: horaMontevideo(fecha),
        };
      }),
      espera: fin.envios
        .filter((envio) => envio.estado === "en_espera")
        .flatMap(({ alertas }) =>
          fin.alertas
            .filter((alerta) => alertas.includes(alerta.id))
            .map(etiqueta),
        ),
    });
    fechas.setUTCDate(fechas.getUTCDate() + 1);
  }
  ahora = instante(fechas, "08:00");
  await informeMensual(servicios);
  return { dias, correos, datos: await almacen.leer() };
}
