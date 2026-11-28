import type { PeriodoComparado } from "@/lib/contracts";

const MS_DIA = 86_400_000;

/** "YYYY-MM-DD" (UTC) de una marca de tiempo. */
function aFecha(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function deFecha(fecha: string): number {
  return Date.parse(`${fecha}T00:00:00.000Z`);
}

/** Suma `dias` (puede ser negativo) a una fecha "YYYY-MM-DD". */
export function sumarDias(fecha: string, dias: number): string {
  return aFecha(deFecha(fecha) + dias * MS_DIA);
}

/**
 * Periodo actual y anterior, todo en UTC:
 * - actual: los `dias` días COMPLETOS que terminan AYER respecto de `ahora` (hoy está
 *   incompleto y GSC/GA4 aún no lo consolidan);
 * - anterior: los mismos `dias` días inmediatamente antes del actual;
 * - mesParcial: mes (YYYY-MM) de `ahora`, cuyo punto en las series mensuales está incompleto.
 */
export function calcularPeriodo(ahora: Date, dias = 28): PeriodoComparado {
  if (!Number.isInteger(dias) || dias < 1) {
    throw new Error("diasPeriodo debe ser un entero positivo.");
  }
  const hoy = aFecha(ahora.getTime());
  const hasta = sumarDias(hoy, -1);
  const desde = sumarDias(hasta, -(dias - 1));
  const anteriorHasta = sumarDias(desde, -1);
  const anteriorDesde = sumarDias(anteriorHasta, -(dias - 1));
  return { desde, hasta, anteriorDesde, anteriorHasta, mesParcial: hoy.slice(0, 7) };
}

/** Los 12 últimos meses (YYYY-MM) terminando en el mes de `ahora`, del más antiguo al actual. */
export function ultimosMeses(ahora: Date, cantidad = 12): string[] {
  const anio = ahora.getUTCFullYear();
  const mes = ahora.getUTCMonth(); // 0..11
  const meses: string[] = [];
  for (let i = cantidad - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(anio, mes - i, 1));
    meses.push(d.toISOString().slice(0, 7));
  }
  return meses;
}

/** ¿La fecha cae dentro del rango cerrado [desde, hasta]? (comparación léxica de ISO). */
export function enRango(fecha: string, desde: string, hasta: string): boolean {
  return fecha >= desde && fecha <= hasta;
}
