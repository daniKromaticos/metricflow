/** Formato de fechas de la pantalla de conexiones: es-AR, zona fija para que servidor y cliente coincidan. */
const LOCALE = "es-AR";
const ZONA = "America/Argentina/Buenos_Aires";

const FECHA_HORA = new Intl.DateTimeFormat(LOCALE, {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: ZONA,
});
const FECHA = new Intl.DateTimeFormat(LOCALE, { dateStyle: "medium", timeZone: "UTC" });
const RELATIVO = new Intl.RelativeTimeFormat(LOCALE, { numeric: "auto" });

export function formatearFechaHora(fecha: Date): string {
  return FECHA_HORA.format(fecha);
}

/** 'YYYY-MM-DD' → "20 nov 2026" (en UTC: el día es un calendario, no un instante). */
export function formatearDiaIso(dia: string): string {
  return FECHA.format(new Date(`${dia}T12:00:00Z`));
}

/** "hace 3 horas", "ayer", "hace un momento". */
export function formatearRelativo(fecha: Date, ahora: Date): string {
  const segundos = Math.round((fecha.getTime() - ahora.getTime()) / 1000);
  const abs = Math.abs(segundos);
  if (abs < 60) return "hace un momento";
  if (abs < 3600) return RELATIVO.format(Math.round(segundos / 60), "minute");
  if (abs < 86_400) return RELATIVO.format(Math.round(segundos / 3600), "hour");
  return RELATIVO.format(Math.round(segundos / 86_400), "day");
}
