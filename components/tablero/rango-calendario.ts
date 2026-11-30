import type { DateRange } from "react-day-picker";
import type { LimitesPeriodo } from "@/lib/contracts";
import { formatearRango } from "./formato";
import { esFechaIso, normalizarRango } from "./periodo";

/** "YYYY-MM-DD" → Date a medianoche LOCAL (lo que espera react-day-picker). */
export function aDia(iso: string): Date {
  const [a = 0, m = 1, d = 1] = iso.split("-").map(Number);
  return new Date(a, m - 1, d);
}

/** Date local → "YYYY-MM-DD". */
export function aIso(dia: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${dia.getFullYear()}-${p(dia.getMonth() + 1)}-${p(dia.getDate())}`;
}

/** Días no elegibles: antes de `minimo` y después de `maximo` (ayer). */
export function diasDeshabilitados(limites?: LimitesPeriodo) {
  if (!limites) return undefined;
  return [{ before: aDia(limites.minimo) }, { after: aDia(limites.maximo) }];
}

/**
 * Cómo reacciona el calendario a un clic en un día (decisión propia, más natural que el modo
 * range por defecto, que ajusta extremos de un rango ya completo):
 * - sin rango, o con rango completo (desde y hasta distintos): empieza uno nuevo en ese día
 *   (queda solo el inicio; basta para aplicarlo como un único día);
 * - con solo el inicio: completa el rango, ordenando los extremos. Pulsar el mismo día otra
 *   vez lo confirma como rango de un solo día (desde = hasta).
 */
export function elegirDia(actual: DateRange | undefined, dia: Date): DateRange {
  const desde = actual?.from;
  const hasta = actual?.to;
  if (!desde || (hasta && aIso(hasta) !== aIso(desde))) return { from: dia, to: undefined };
  const [a, b] = dia < desde ? [dia, desde] : [desde, dia];
  return { from: a, to: b };
}

/** ¿Se puede aplicar? Hace falta al menos el inicio; sin fin es un único día. */
export function rangoAplicable(rango: DateRange | undefined): boolean {
  return Boolean(rango?.from);
}

/** Rango del calendario → fechas ISO normalizadas (orden y límites). Null si no hay inicio. */
export function rangoAIso(
  rango: DateRange | undefined,
  limites?: LimitesPeriodo,
): { desde: string; hasta: string } | null {
  if (!rango?.from) return null;
  const d = aIso(rango.from);
  const h = rango.to ? aIso(rango.to) : d;
  if (!esFechaIso(d) || !esFechaIso(h)) return null;
  return normalizarRango(d, h, limites);
}

/** Texto del rango elegido: «12 oct – 3 nov 2026», o un día suelto. */
export function textoRango(rango: DateRange | undefined): string {
  if (!rango?.from) return "Elige un día de inicio";
  const d = aIso(rango.from);
  const h = rango.to ? aIso(rango.to) : d;
  return d === h ? formatearRango(d, d).replace(/^.* – /, "") : formatearRango(d, h);
}
