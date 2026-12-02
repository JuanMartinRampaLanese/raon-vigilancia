import { corridaProgramada } from "../../lib/tareas/programadas";

export const config = { schedule: "@hourly" };
export default function ejecutar() {
  return corridaProgramada("parecidos");
}
