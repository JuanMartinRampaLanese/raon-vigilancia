export type Estado = "bien" | "revisar" | "riesgo" | "sin_datos";
export type Area = "correo" | "web";
export type IdControl =
  | "spf"
  | "dkim"
  | "dmarc"
  | "https"
  | "certificado"
  | "encabezados"
  | "servidor";
export type Proveedor =
  | "google"
  | "microsoft"
  | "zoho"
  | "cloudflare"
  | "otro"
  | "ninguno"
  | "desconocido";

export type MotivoFallo = "timeout" | "error";
export type Resultado<T> =
  { ok: true; valor: T } | { ok: false; motivo: MotivoFallo };

export interface RegistroSugerido {
  tipo: "TXT";
  nombre: string;
  valor: string;
}

export interface Hallazgo {
  id: IdControl;
  area: Area;
  estado: Estado;
  codigo: string;
  titulo: string;
  resumen: string;
  queHacer?: string;
  detalle?: string;
  registroSugerido?: RegistroSugerido;
  datos: Record<string, string | number | boolean | null>;
}

export interface Informe {
  version: 1;
  dominio: string;
  dominioMostrado: string;
  fecha: string;
  correo: { proveedor: Proveedor; recibeCorreo: boolean; mx: string[] };
  web: { host: string | null; nota?: string };
  general: "bien" | "revisar" | "riesgo";
  hallazgos: Hallazgo[];
  prioridades: IdControl[];
  duracionMs: number;
}

export interface RespuestaWeb {
  url: string;
  estado: number;
  redirecciones: string[];
  urlFinal: string;
  encabezados: Record<string, string>;
}

export interface Certificado {
  valido: boolean;
  error?: string;
  emisor: string;
  venceEl: string;
  nombres: string[];
  protocolo: string;
}

export interface DatosCrudos {
  dominio: string;
  organizacional: string;
  mx: Resultado<{ prioridad: number; host: string }[]>;
  txtRaiz: Resultado<string[]>;
  txtIncluidos: Record<string, Resultado<string[]>>;
  dmarc: Resultado<string[]>;
  dmarcDe: string;
  dkim: Record<string, Resultado<string[]>>;
  web: {
    host: string | null;
    https: Resultado<RespuestaWeb> | null;
    http: Resultado<RespuestaWeb> | null;
    certificado: Resultado<Certificado> | null;
  };
}

export interface EntradaNormalizada {
  dominio: string;
  dominioMostrado: string;
  organizacional: string;
}

export type CodigoErrorDominio =
  | "vacio"
  | "muy_largo"
  | "caracteres_invalidos"
  | "es_ip"
  | "no_publico"
  | "es_sufijo"
  | "casilla_gratuita"
  | "inexistente";

export interface ErrorDominio {
  codigo: CodigoErrorDominio;
  mensaje: string;
}

export type ResultadoNormalizacion =
  { ok: true; valor: EntradaNormalizada } | { ok: false; error: ErrorDominio };
