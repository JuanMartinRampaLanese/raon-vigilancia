import type { Estado, IdControl, Informe } from "@/lib/chequeo/modelo";

export interface Cliente {
  id: string;
  nombre: string;
  contacto: string;
  emailsAviso: string[];
  telefono?: string;
  whatsappConsentimiento: boolean;
  activo: boolean;
  altaEl: string;
  notas?: string;
}

export interface Dominio {
  id: string;
  clienteId: string;
  dominio: string;
  selectorDkim?: string;
  activo: boolean;
  ultimaRevisionEl?: string;
  referencia?: Informe;
  confirmarPendiente: boolean;
  parecidosRevisadosEl?: string;
}

export interface Revision {
  id: string;
  dominioId: string;
  fecha: string;
  general: Estado;
  informe: Informe;
}

export type TipoAlerta =
  | "empeoro"
  | "cambio"
  | "mejoro"
  | "renovado"
  | "parecido_nuevo"
  | "bienvenida";
export type EstadoAlerta =
  "pendiente" | "confirmada" | "descartada" | "enviada" | "registrada";
export type Destino = "cliente" | "raon" | "informe";

export interface Alerta {
  id: string;
  dominioId: string;
  revisionId?: string;
  tipo: TipoAlerta;
  control?: IdControl;
  antes?: { estado: Estado; codigo: string };
  despues?: { estado: Estado; codigo: string };
  parecido?: string;
  mensaje: string;
  destino: Destino;
  estado: EstadoAlerta;
  creadaEl: string;
  enviadaEl?: string;
  resuelta?: boolean;
}

export type AlertaNueva = Omit<Alerta, "id" | "dominioId" | "revisionId">;
export type RiesgoParecido = "alto" | "medio" | "bajo";

export interface Parecido {
  id: string;
  dominioId: string;
  candidato: string;
  tecnica: string;
  tieneWeb: boolean;
  tieneMx: boolean;
  riesgo: RiesgoParecido;
  detectadoEl: string;
  ultimoVistoEl: string;
  estado: "activo" | "caido" | "propio" | "ignorado";
  lineaBase?: boolean;
  caidoEl?: string;
}

export interface Envio {
  id: string;
  clienteId?: string;
  clave: string;
  tipo: "alerta" | "aviso_raon" | "bienvenida" | "informe_mensual";
  canal: "email" | "whatsapp";
  para: string[];
  asunto: string;
  estado: "enviando" | "enviado" | "error" | "en_espera" | "fallido";
  ultimoIntentoEl?: string;
  primerIntentoEl?: string;
  erroresSeguidos?: number;
  error?: string;
  idProveedor?: string;
  creadoEl: string;
}
