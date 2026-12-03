import type { DatosAlmacen } from "@/lib/almacen";
import type { Estado, Informe } from "@/lib/chequeo/modelo";
import { TITULOS } from "@/lib/chequeo/textos";
import { fechaCorta, hoy, nombreMes } from "@/lib/fechas";
import type {
  Alerta,
  Cliente,
  Dominio,
  Parecido,
  Revision,
} from "@/lib/modelo";

export interface ConfigCorreo {
  desde: string;
  raon: string;
  chequeoUrl: string;
  emailPrueba?: string;
}

export interface Correo {
  desde: string;
  responderA: string;
  para: string[];
  cco: string[];
  asunto: string;
  texto: string;
  html: string;
}

export interface DetalleAlerta {
  alerta: Alerta;
  dominio: Dominio;
  informe?: Informe;
}

const CIERRE =
  "Si querés que lo arreglemos, respondé este mail o escribinos por WhatsApp.";
const ESTADOS: Record<Estado, string> = {
  bien: "✓ Bien",
  revisar: "⚠ Revisar",
  riesgo: "✕ Riesgo",
  sin_datos: "○ Sin datos",
};

export function sustituir(plantilla: string, valores: Record<string, string>) {
  return plantilla.replace(/\{(\w+)\}/g, (original, clave: string) =>
    Object.hasOwn(valores, clave) ? valores[clave] : original,
  );
}

function escapar(linea: string) {
  const entidades: Record<string, string> = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  };
  return linea.replace(/[&<>"']/g, (letra) => entidades[letra]);
}

function correo(
  config: ConfigCorreo,
  para: string[],
  asunto: string,
  lineas: string[],
  conCopia = false,
): Correo {
  const cco = conCopia && !para.includes(config.raon) ? [config.raon] : [];
  const cuerpoHtml = lineas
    .map((linea) =>
      /^https?:\/\//.test(linea)
        ? `<p><a href="${escapar(linea)}">${escapar(linea)}</a></p>`
        : linea
          ? `<p>${escapar(linea)}</p>`
          : "",
    )
    .join("\n");
  const originales = [...para, ...cco].join(", ");
  return {
    desde: config.desde,
    responderA: config.raon,
    para: config.emailPrueba ? [config.emailPrueba] : para,
    cco: config.emailPrueba ? [] : cco,
    asunto: (config.emailPrueba ? `[PRUEBA → ${originales}] ` : "") + asunto,
    texto: lineas.join("\n"),
    html: [
      "<!doctype html>",
      '<html lang="es">',
      '<head><meta charset="utf-8"></head>',
      "<body>",
      cuerpoHtml,
      "</body>",
      "</html>",
    ].join("\n"),
  };
}

function enlace(config: ConfigCorreo, dominio: Dominio) {
  return `${config.chequeoUrl.replace(/\/$/, "")}/d/${encodeURIComponent(dominio.dominio)}`;
}

function prioridades(informe?: Informe) {
  return (
    informe?.prioridades.map((id) => {
      const control = informe.hallazgos.find((hallazgo) => hallazgo.id === id);
      return control?.queHacer
        ? `${TITULOS[id]}: ${control.queHacer}`
        : TITULOS[id];
    }) ?? []
  );
}

function datosAlerta(
  { alerta, dominio, informe }: DetalleAlerta,
  config: ConfigCorreo,
) {
  const control = informe?.hallazgos.find(({ id }) => id === alerta.control);
  const parecido = alerta.tipo === "parecido_nuevo";
  return [
    dominio.dominio,
    alerta.mensaje,
    ...(control
      ? [
          ESTADOS[control.estado],
          ...(alerta.mensaje.includes(control.resumen)
            ? []
            : [control.resumen]),
          ...(control.queHacer ? [control.queHacer] : []),
        ]
      : []),
    ...(parecido
      ? [
          "El nombre se parece al de tu dominio. Verificá el remitente y la dirección antes de abrir enlaces o compartir datos.",
        ]
      : []),
    enlace(config, dominio),
  ];
}

export function correoAlertas(
  cliente: Cliente,
  detalles: DetalleAlerta[],
  config: ConfigCorreo,
) {
  const { alerta, dominio } = detalles[0];
  const titulo = alerta.control ? TITULOS[alerta.control] : "Dominio parecido";
  const asunto =
    detalles.length === 1
      ? sustituir("Cambio en la seguridad de {dominio}: {titulo}", {
          dominio: dominio.dominio,
          titulo,
        })
      : `Cambios en la seguridad de tus dominios (${detalles.length})`;
  return correo(
    config,
    cliente.emailsAviso,
    asunto,
    [
      `Hola, ${cliente.contacto}.`,
      "",
      ...detalles.flatMap((detalle) => [...datosAlerta(detalle, config), ""]),
      CIERRE,
    ],
    true,
  );
}

export function avisoRaon(
  cliente: Cliente,
  detalle: DetalleAlerta,
  config: ConfigCorreo,
) {
  const { alerta, dominio } = detalle;
  return correo(
    config,
    [config.raon],
    `[Vigilancia] ${cliente.nombre} — ${dominio.dominio}: ${alerta.mensaje}`,
    datosAlerta(detalle, config),
  );
}

export function avisoEnvioFallido(
  cliente: Cliente,
  clave: string,
  config: ConfigCorreo,
  motivo = "Quedó fallido después de 5 errores seguidos.",
) {
  return correo(
    config,
    [config.raon],
    `[Vigilancia] ${cliente.nombre} — Falló un envío de correo`,
    [`Envío ${clave}. ${motivo}`],
  );
}

export function bienvenida(
  cliente: Cliente,
  { dominio, informe }: DetalleAlerta,
  config: ConfigCorreo,
) {
  const asunto = `Empezamos a vigilar ${dominio.dominio}`;
  const acciones = prioridades(informe);
  return correo(config, cliente.emailsAviso, asunto, [
    `Hola, ${cliente.contacto}.`,
    "",
    asunto + ".",
    `Estado actual: ${ESTADOS[informe?.general ?? "sin_datos"]}.`,
    "Lo que arreglaría ya",
    ...(acciones.length
      ? acciones
      : ["Por ahora no hay arreglos prioritarios."]),
    "",
    "Vas a recibir avisos cuando algo cambie y un informe por mes.",
    enlace(config, dominio),
  ]);
}

export interface ResumenDominio {
  dominio: Dominio;
  ultimo?: Informe;
  revisiones: Revision[];
  alertas: Alerta[];
  parecidos: Parecido[];
}

export function resumirDominio(
  datos: DatosAlmacen,
  dominio: Dominio,
  mes: string,
): ResumenDominio {
  const enMes = (fecha: string) => hoy(fecha).slice(0, 7) === mes;
  const revisiones = datos.revisiones.filter(
    ({ dominioId }) => dominioId === dominio.id,
  );
  const ultima = revisiones.reduce<Revision | undefined>(
    (anterior, actual) =>
      !anterior || actual.fecha >= anterior.fecha ? actual : anterior,
    undefined,
  );
  return {
    dominio,
    ultimo: ultima?.informe,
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
        lineaBase: parecido.lineaBase && enMes(parecido.detectadoEl),
        caidoEl:
          parecido.caidoEl && enMes(parecido.caidoEl)
            ? parecido.caidoEl
            : undefined,
      }))
      .filter(({ lineaBase, caidoEl }) => lineaBase || caidoEl),
  };
}

function balance(cambios: number, arreglos: number) {
  if (!cambios && !arreglos) return "No hubo cambios.";
  const resumen =
    cambios === 1
      ? "Hubo un cambio para revisar"
      : `Hubo ${cambios} cambios para revisar`;
  if (!arreglos) return resumen + ".";
  const mejoras = arreglos === 1 ? "una mejora" : `${arreglos} mejoras`;
  return cambios
    ? `${resumen} y ${mejoras}.`
    : `No hubo cambios para revisar y hubo ${mejoras}.`;
}

export function correoInforme(
  cliente: Cliente,
  mes: string,
  dominios: ResumenDominio[],
  config: ConfigCorreo,
) {
  const nombre = nombreMes(mes);
  const asunto = `Informe de vigilancia — ${nombre} de ${mes.slice(0, 4)}`;
  const lineas = [`Hola, ${cliente.contacto}.`, ""];
  for (const { dominio, ultimo, revisiones, alertas, parecidos } of dominios) {
    const dias = new Set(revisiones.map(({ fecha }) => hoy(fecha))).size;
    const cambios = alertas.filter(
      ({ tipo }) => tipo === "empeoro" || tipo === "cambio",
    ).length;
    const arreglos = alertas.filter(
      ({ tipo }) => tipo === "mejoro" || tipo === "renovado",
    ).length;
    const vence = ultimo?.hallazgos.find(({ id }) => id === "certificado")
      ?.datos.venceEl;
    lineas.push(
      `En ${nombre} revisamos ${dominio.dominio} durante ${dias} ${dias === 1 ? "día" : "días"}. ${balance(cambios, arreglos)}`,
      `Estado actual: ${ESTADOS[ultimo?.general ?? "sin_datos"]}.`,
      ...Object.entries(TITULOS).map(
        ([id, titulo]) =>
          `${titulo}: ${ESTADOS[ultimo?.hallazgos.find((control) => control.id === id)?.estado ?? "sin_datos"]}`,
      ),
      `Vencimiento del certificado: ${typeof vence === "string" ? fechaCorta(vence) : "Sin datos"}.`,
      "Lo que arreglaría este mes",
      ...(prioridades(ultimo).length
        ? prioridades(ultimo)
        : ["Por ahora no hay arreglos prioritarios."]),
      "Lo que pasó en el mes",
    );
    const eventos = alertas
      .filter(({ tipo }) => tipo !== "parecido_nuevo")
      .map((alerta) => {
        const fecha = alerta.enviadaEl ?? alerta.creadaEl;
        return `${fechaCorta(fecha)} · ${alerta.mensaje}`;
      });
    lineas.push(...(eventos.length ? eventos : ["Sin novedades."]));

    const nuevos = alertas
      .filter(({ tipo }) => tipo === "parecido_nuevo")
      .map(({ creadaEl, mensaje }) => `${fechaCorta(creadaEl)} · ${mensaje}`);
    const existentes = parecidos
      .filter(({ lineaBase }) => lineaBase)
      .map(({ candidato }) => candidato);
    const caidos = parecidos.flatMap(({ caidoEl, candidato }) =>
      caidoEl ? [`${fechaCorta(caidoEl)} · ${candidato}`] : [],
    );
    if (nuevos.length || existentes.length || caidos.length) {
      lineas.push("", "Dominios parecidos");
      if (nuevos.length) lineas.push("Nuevos", ...nuevos);
      if (existentes.length) lineas.push("Ya existían", ...existentes);
      if (caidos.length) lineas.push("Dejaron de aparecer en DNS", ...caidos);
    }
    lineas.push(enlace(config, dominio), "");
  }
  return correo(config, cliente.emailsAviso, asunto, [...lineas, CIERRE]);
}
