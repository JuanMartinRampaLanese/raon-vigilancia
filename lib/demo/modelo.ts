import type { DatosAlmacen } from "@/lib/almacen";

export type TareaDemo = "revisar" | "parecidos" | "informe";
export interface CorridaDemo {
  fecha: string;
  dominios: number;
  errores: number;
  enCurso?: boolean;
}
export type CambiosDemo = Pick<
  DatosAlmacen,
  "dominios" | "revisiones" | "alertas" | "parecidos" | "envios"
>;
export interface PasoDemo {
  fecha: string;
  cambios: CambiosDemo;
  nuevosCorreos: string[];
  corridas: Partial<Record<TareaDemo, CorridaDemo>>;
}
export interface DemoEstado {
  versionEscenario: 2;
  fecha: string;
  paso: number;
  datos: DatosAlmacen;
  avances: PasoDemo[];
  resueltas: string[];
  corridas: Partial<Record<TareaDemo, CorridaDemo>>;
}
export const CONFIG_DEMO = {
  desde: "vigilancia@raon.example",
  raon: "contacto@raon.example",
  chequeoUrl: "https://chequeo.example",
  dominiosPorCorrida: 6,
};
