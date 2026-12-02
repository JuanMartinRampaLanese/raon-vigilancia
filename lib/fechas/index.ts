export const ZONA_HORARIA = "America/Montevideo";
const fechaLocal = new Intl.DateTimeFormat("sv-SE", { timeZone: ZONA_HORARIA });
const horaLocal = new Intl.DateTimeFormat("en-GB", {
  timeZone: ZONA_HORARIA,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function hoy(ahora: string | Date) {
  return fechaLocal.format(new Date(ahora));
}

export function hora(ahora: string | Date) {
  return horaLocal.format(new Date(ahora));
}

export function horarioCliente(ahora: string | Date) {
  const local = hora(ahora);
  return local >= "08:00" && local <= "20:00";
}

export function mesAnterior(ahora: string | Date) {
  const [anio, mes] = hoy(ahora).split("-").map(Number);
  return new Date(Date.UTC(anio, mes - 2, 1)).toISOString().slice(0, 7);
}

export function fechaCorta(fecha: string) {
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(fecha) ? fecha : hoy(fecha);
  return dia.split("-").reverse().join("/");
}

export function nombreMes(mes: string) {
  return new Intl.DateTimeFormat("es-UY", {
    month: "long",
    timeZone: ZONA_HORARIA,
  })
    .format(new Date(mes + "-15T12:00:00Z"))
    .toLocaleLowerCase("es-UY");
}

export function sumarDias(fecha: string, dias: number) {
  const ancla = new Date(fecha.slice(0, 10) + "T12:00:00Z");
  ancla.setUTCDate(ancla.getUTCDate() + dias);
  return ancla.toISOString().slice(0, 10);
}
