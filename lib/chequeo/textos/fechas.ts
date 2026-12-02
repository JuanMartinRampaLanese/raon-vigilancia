const FORMATO_FECHA = new Intl.DateTimeFormat("es-UY", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "America/Montevideo",
});

export function formatearFecha(fecha: Date | string): string {
  return FORMATO_FECHA.format(
    typeof fecha === "string" ? new Date(fecha) : fecha,
  );
}
