import type { Kpi, FormatoValor, PuntoMensual, SerieMensual } from "@/lib/contracts";

/** variacion = (valor − anterior) / anterior; null si no hay anterior o es 0. */
export function variacion(valor: number, anterior: number | null): number | null {
  if (anterior === null || anterior === 0) return null;
  const v = (valor - anterior) / anterior;
  return Number.isFinite(v) ? v : null;
}

export function crearKpi(
  etiqueta: string,
  valor: number,
  anterior: number | null,
  formato: FormatoValor,
  mejorSiBaja = false,
): Kpi {
  return { etiqueta, valor, anterior, variacion: variacion(valor, anterior), formato, mejorSiBaja };
}

/** KPI de una fuente sin conectar: valor 0 y sin anterior (la UI mira `actualizacion`). */
export function kpiVacio(etiqueta: string, formato: FormatoValor, mejorSiBaja = false): Kpi {
  return crearKpi(etiqueta, 0, null, formato, mejorSiBaja);
}

/** CTR = clics / impresiones (0 si no hay impresiones). */
export function ctr(clics: number, impresiones: number): number {
  return impresiones > 0 ? Math.min(1, clics / impresiones) : 0;
}

/** Cociente que devuelve 0 si el divisor es 0. */
export function dividir(a: number, b: number): number {
  return b > 0 ? a / b : 0;
}

export function suma(valores: readonly number[]): number {
  let total = 0;
  for (const v of valores) total += v;
  return total;
}

/**
 * Media de posiciones ponderada por impresiones. Si todas las impresiones son 0 se usa la
 * media simple; sin elementos devuelve null.
 */
export function posicionPonderada(
  items: readonly { posicion: number; impresiones: number }[],
): number | null {
  if (items.length === 0) return null;
  const pesos = suma(items.map((i) => i.impresiones));
  if (pesos === 0) return suma(items.map((i) => i.posicion)) / items.length;
  return suma(items.map((i) => i.posicion * i.impresiones)) / pesos;
}

/** Agrupa por mes (YYYY-MM) los elementos con `fecha`. */
export function agruparPorMes<T extends { fecha: string }>(items: readonly T[]): Map<string, T[]> {
  const mapa = new Map<string, T[]>();
  for (const item of items) {
    const mes = item.fecha.slice(0, 7);
    const lista = mapa.get(mes);
    if (lista) lista.push(item);
    else mapa.set(mes, [item]);
  }
  return mapa;
}

/**
 * Serie mensual. `valorDe` recibe los elementos del mes y devuelve el valor, o null para
 * omitir el punto (mes sin datos en métricas no aditivas como posición o visibilidad).
 */
export function serieMensual<T extends { fecha: string }>(
  clave: string,
  etiqueta: string,
  formato: FormatoValor,
  meses: readonly string[],
  items: readonly T[],
  valorDe: (delMes: T[]) => number | null,
): SerieMensual {
  const porMes = agruparPorMes(items);
  const puntos: PuntoMensual[] = [];
  for (const mes of meses) {
    const valor = valorDe(porMes.get(mes) ?? []);
    if (valor !== null && Number.isFinite(valor)) puntos.push({ mes, valor });
  }
  return { clave, etiqueta, formato, puntos };
}

/** Comparador determinista: número descendente y luego texto ascendente. */
export function porDescYTexto<T>(
  num: (t: T) => number,
  texto: (t: T) => string,
): (a: T, b: T) => number {
  return (a, b) => num(b) - num(a) || (texto(a) < texto(b) ? -1 : texto(a) > texto(b) ? 1 : 0);
}

/** Ranking por clics desc, impresiones desc y clave asc (sin trucos numéricos). */
export function porClicsImpresiones<T extends { clics: number; impresiones: number }>(
  clave: (t: T) => string,
): (a: T, b: T) => number {
  return (a, b) =>
    b.clics - a.clics ||
    b.impresiones - a.impresiones ||
    (clave(a) < clave(b) ? -1 : clave(a) > clave(b) ? 1 : 0);
}
