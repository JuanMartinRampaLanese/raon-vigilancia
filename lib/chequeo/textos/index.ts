import type { IdControl, Proveedor } from "@/lib/chequeo/modelo";

export const TITULOS: Record<IdControl, string> = {
  spf: "Quién puede mandar mails con tu dominio (SPF)",
  dkim: "Firma de tus mails (DKIM)",
  dmarc: "Protección contra mails falsos (DMARC)",
  https: "Conexión segura (HTTPS)",
  certificado: "Certificado de la web",
  encabezados: "Configuración de seguridad de la web",
  servidor: "Versiones visibles del servidor",
};

export interface TextoControl {
  resumen: string;
  queHacer?: string;
  detalle?: string;
}

export const NOMBRES_PROVEEDOR: Record<Proveedor, string> = {
  google: "Google Workspace",
  microsoft: "Microsoft 365",
  zoho: "Zoho Mail",
  cloudflare: "Cloudflare (solo reenvía el correo)",
  otro: "Otro proveedor",
  ninguno: "No recibe correo",
  desconocido: "No pudimos consultarlo",
};

export function nombreProveedor(proveedor: Proveedor): string {
  return NOMBRES_PROVEEDOR[proveedor];
}

export function tituloPrioridades(cantidad: number): string {
  if (cantidad === 0) return "No encontramos nada urgente para arreglar";
  if (cantidad === 1) return "Lo que arreglaría ya";
  return `Las ${cantidad} cosas que arreglaría ya`;
}

const TEXTOS: Record<string, TextoControl> = {
  "consulta.sin_datos": {
    resumen: "No pudimos revisarlo ahora. Probá de nuevo en unos minutos.",
  },
  "spf.ausente": {
    resumen:
      "No hay una lista pública de quién puede mandar mails con este dominio.",
    queHacer: "Publicá un único registro SPF válido.",
  },
  "spf.duplicado": {
    resumen: "Hay dos registros SPF y eso anula los dos.",
    queHacer: "Unificá todas las autorizaciones en un solo registro SPF.",
  },
  "spf.permite_todo": {
    resumen:
      "El registro permite que cualquier servidor mande mails con este dominio.",
    queHacer:
      "Reemplazá +all por una política restrictiva cuando confirmes todos los remitentes.",
  },
  "spf.demasiadas_consultas": {
    resumen:
      "El SPF hace más de 10 consultas y los servidores de correo lo descartan.",
    queHacer: "Reducí los include y mecanismos que consultan DNS.",
  },
  "spf.include_roto": {
    resumen: "El SPF apunta a un registro que no existe o no publica SPF.",
    queHacer: "Corregí o eliminá el include que no responde con un SPF válido.",
  },
  "spf.falta_proveedor": {
    resumen: "El SPF no incluye al proveedor que recibe el correo.",
    queHacer:
      "Agregá la autorización indicada por tu proveedor dentro del único SPF.",
  },
  "spf.neutral": {
    resumen: "El SPF no le dice nada al servidor que recibe el mail.",
    queHacer:
      "Terminá el registro con ~all o -all cuando confirmes los remitentes.",
  },
  "spf.ptr": {
    resumen: "El SPF usa el mecanismo ptr, que está obsoleto.",
    queHacer:
      "Reemplazá ptr por mecanismos actuales indicados por tu proveedor.",
  },
  "spf.ok": { resumen: "El dominio publica una única lista SPF utilizable." },
  "dkim.no_aplica": {
    resumen: "El dominio no recibe correo, así que esta firma no aplica.",
  },
  "dkim.ok": { resumen: "Encontramos al menos una firma DKIM fuerte." },
  "dkim.clave_corta": {
    resumen: "La firma DKIM encontrada usa una clave corta.",
    queHacer:
      "La firma {selectores} usa una clave de {bits} bits. Pedile a quien te da ese servicio que la cambie por una de 2048 bits.",
  },
  "dkim.revocada": {
    resumen: "La clave DKIM encontrada está revocada.",
    queHacer: "Activá una clave vigente en el proveedor de correo.",
  },
  "dkim.no_encontrado": {
    resumen:
      "No encontramos la firma DKIM en los nombres más comunes. Puede estar con otro nombre: confirmalo en el panel de tu correo.",
  },
  "dmarc.ausente": {
    resumen:
      "Nada le indica a un servidor de correo que frene un mail falso enviado a nombre de {dominio}.",
    queHacer:
      "Publicá DMARC y empezá con una política acorde al uso del dominio.",
  },
  "dmarc.duplicado": {
    resumen: "Hay más de un registro DMARC y la política deja de ser válida.",
    queHacer: "Dejá un único registro DMARC.",
  },
  "dmarc.mal_formado": {
    resumen: "El registro DMARC no tiene una política válida.",
    queHacer: "Corregí p= para que sea none, quarantine o reject.",
  },
  "dmarc.solo_observa": {
    resumen:
      "Tiene DMARC, pero solo observa: un mail falso a tu nombre igual puede llegar.",
    queHacer: "Revisá los reportes 2 a 4 semanas y pasá a p=quarantine.",
  },
  "dmarc.pct_parcial": {
    resumen: "La protección se aplica solo al {pct} % de los mails falsos.",
    queHacer: "Subí pct gradualmente hasta 100.",
  },
  "dmarc.subdominios_sin_proteccion": {
    resumen:
      "La política principal protege, pero deja los subdominios solo en observación.",
    queHacer: "Aplicá quarantine o reject también en sp=.",
  },
  "dmarc.reportes_a_ejemplo": {
    resumen:
      "Los reportes van a una dirección de ejemplo que no es tuya: nadie se entera si intentan mandar mails falsos a tu nombre, y algunos de esos dominios tienen dueño.",
    queHacer: "Usá una dirección real que controles.",
  },
  "dmarc.sin_reportes": {
    resumen:
      "La política frena mails falsos, aunque conviene recibir reportes para detectar intentos.",
  },
  "dmarc.ok": {
    resumen: "La política indica frenar los mails falsos y envía reportes.",
  },
  "https.ausente": {
    resumen: "La web no usa HTTPS: lo que se escribe en ella viaja sin cifrar.",
    queHacer: "Activá HTTPS antes de recibir datos de visitantes.",
  },
  "https.sin_redireccion": {
    resumen:
      "La web segura funciona, pero la versión HTTP no redirige automáticamente.",
    queHacer: "Redirigí todo pedido HTTP a HTTPS.",
  },
  "https.ok": {
    resumen:
      "La web usa HTTPS y no deja la versión HTTP abierta sin redirigir.",
  },
  "certificado.vencido": {
    resumen: "El certificado de la web está vencido.",
    queHacer: "Renová el certificado y revisá la renovación automática.",
  },
  "certificado.nombre": {
    resumen: "El certificado no corresponde al nombre de esta web.",
    queHacer: "Emití un certificado que incluya este dominio.",
  },
  "certificado.no_confiable": {
    resumen: "El navegador no puede confiar en la cadena del certificado.",
    queHacer:
      "Instalá un certificado de una autoridad confiable con su cadena completa.",
  },
  "certificado.por_vencer": {
    resumen: "Al certificado le quedan {dias} días.",
    queHacer:
      "Con renovación automática se renueva unos 30 días antes; si faltan menos de 20, probablemente esa renovación falló.",
  },
  "certificado.ok": { resumen: "El certificado es válido y vence el {fecha}." },
  "encabezados.ok": {
    resumen: "La web publica los cinco encabezados de seguridad revisados.",
  },
  "encabezados.faltan": {
    resumen: "Faltan estas protecciones del navegador: {faltan}.",
    queHacer:
      "Agregá los encabezados indicados en el servidor o la plataforma.",
  },
  "servidor.php_sin_soporte": {
    resumen:
      "Tu web usa PHP {version}, que ya no recibe arreglos de seguridad.",
    queHacer: "Probá la web y actualizá PHP a una versión con soporte.",
  },
  "servidor.muestra_version": {
    resumen: "La respuesta pública muestra una versión exacta del servidor.",
    queHacer: "Ocultá el número de versión en los encabezados públicos.",
  },
  "servidor.ok": {
    resumen: "La respuesta no muestra versiones de software problemáticas.",
  },
};

export function completarPlantilla(
  plantilla: string,
  variables: Record<string, string | number | boolean | null | undefined>,
): string {
  return plantilla.replace(/\{([a-z]+)\}/giu, (coincidencia, clave: string) => {
    const valor = variables[clave];
    return valor === undefined || valor === null ? coincidencia : String(valor);
  });
}

export function obtenerTexto(
  codigo: string,
  variables: Record<string, string | number | boolean | null | undefined> = {},
): TextoControl {
  const base = codigo.endsWith(".sin_datos")
    ? TEXTOS["consulta.sin_datos"]
    : TEXTOS[codigo];
  if (!base) throw new Error(`Falta el texto para ${codigo}`);
  return {
    resumen: completarPlantilla(base.resumen, variables),
    ...(base.queHacer
      ? { queHacer: completarPlantilla(base.queHacer, variables) }
      : {}),
    ...(base.detalle
      ? { detalle: completarPlantilla(base.detalle, variables) }
      : {}),
  };
}

export function indicacionDkim(proveedor: Proveedor): string {
  if (proveedor === "google") {
    return "Activá la firma en la consola de Google Workspace (Aplicaciones → Google Workspace → Gmail → Autenticar correo electrónico), publicá el registro que te da y tocá Iniciar autenticación.";
  }
  if (proveedor === "microsoft") {
    return "Activá DKIM en el portal de Microsoft Defender (Correo electrónico y colaboración → Políticas y reglas → Políticas de amenazas → DKIM) y creá los dos registros CNAME que te indica.";
  }
  return "Pedile a tu proveedor de correo o de hosting que active la firma DKIM y te pase el registro para publicar.";
}

export { formatearFecha } from "./fechas";
export { FIN_SOPORTE_PHP } from "./versiones";
