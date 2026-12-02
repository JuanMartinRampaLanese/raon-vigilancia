import type { Correo } from "@/lib/correos";
import type {
  Alerta,
  Cliente,
  Dominio,
  Envio,
  Parecido,
  Revision,
} from "@/lib/modelo";

export interface EnvioPendiente extends Envio {
  correo: Correo;
  alertas: string[];
  paraCliente: boolean;
  manual?: boolean;
}

export interface ProgresoParecidos {
  resueltos: string[];
  ultimaCorridaEl: string;
  interrumpido: boolean;
}

export interface DatosAlmacen {
  clientes: Cliente[];
  dominios: Dominio[];
  revisiones: Revision[];
  alertas: Alerta[];
  parecidos: Parecido[];
  envios: EnvioPendiente[];
  intentosRevision: Record<
    string,
    { fallos: number; inexistente: boolean; ultimaCorridaEl: string }
  >;
  progresoParecidos: Record<string, ProgresoParecidos>;
}

export interface Almacen {
  leer(): Promise<DatosAlmacen>;
  actualizar<T>(cambio: (datos: DatosAlmacen) => T): Promise<T>;
}
