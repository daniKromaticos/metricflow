import { MAX_DIAS_SERIE_DIARIA } from "@/lib/contracts";
import type {
  Kpi,
  FormatoValor,
  PuntoMensual,
  PuntoSerie,
  SerieMensual,
  SeriePeriodo,
} from "@/lib/contracts";
import { sumarDias } from "./periodos";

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

function diaUtc(fecha: string): number {
  return Date.UTC(+fecha.slice(0, 4), +fecha.slice(5, 7) - 1, +fecha.slice(8, 10)) / 86_400_000;
}

/**
 * Estima un total NO sumable (usuarios, alcance) de un rango sin entrada exacta.
 * 1. Entrada con desde/hasta idénticos: exacto.
 * 2. Entre las que solapan, la de mayor solape relativo (días solapados / días de la unión,
 *    así una de duración parecida gana a la del histórico completo; empate: la que empieza
 *    antes). Estimado = valor × sumable(rango) / sumable(base), acotado por `cota`.
 * 3. Sin solape (o base sin métrica sumable): `respaldo()`.
 */
export function estimarNoSumableDetalle(
  desde: string,
  hasta: string,
  entradas: readonly { desde: string; hasta: string; valor: number }[],
  sumable: (desde: string, hasta: string) => number,
  cota: number,
  respaldo: () => number,
): { valor: number; exacto: boolean } {
  const exacto = entradas.find((e) => e.desde === desde && e.hasta === hasta);
  if (exacto) return { valor: exacto.valor, exacto: true };
  const d0 = diaUtc(desde);
  const d1 = diaUtc(hasta);
  let mejor: { e: (typeof entradas)[number]; score: number } | null = null;
  for (const e of entradas) {
    const e0 = diaUtc(e.desde);
    const e1 = diaUtc(e.hasta);
    const solape = Math.min(d1, e1) - Math.max(d0, e0) + 1;
    if (solape <= 0) continue;
    const union = Math.max(d1, e1) - Math.min(d0, e0) + 1;
    const score = solape / union;
    if (!mejor || score > mejor.score || (score === mejor.score && e.desde < mejor.e.desde)) {
      mejor = { e, score };
    }
  }
  if (!mejor) return { valor: respaldo(), exacto: false };
  const base = sumable(mejor.e.desde, mejor.e.hasta);
  if (base <= 0) return { valor: respaldo(), exacto: false };
  return {
    valor: Math.min(Math.round((mejor.e.valor * sumable(desde, hasta)) / base), cota),
    exacto: false,
  };
}

/** Como `estimarNoSumableDetalle`, solo el valor. */
export function estimarNoSumable(
  desde: string,
  hasta: string,
  entradas: readonly { desde: string; hasta: string; valor: number }[],
  sumable: (desde: string, hasta: string) => number,
  cota: number,
  respaldo: () => number,
): number {
  return estimarNoSumableDetalle(desde, hasta, entradas, sumable, cota, respaldo).valor;
}

/** Marca el KPI como aproximado solo si `aproximado` es true (si no, no añade la clave). */
export function conAproximado(kpi: Kpi, aproximado: boolean): Kpi {
  return aproximado ? { ...kpi, aproximado: true } : kpi;
}

/**
 * Marca un KPI como "sin dato": el periodo actual no tiene datos de la fuente (sync retrasada,
 * fuente caída). El valor 0 no es una medición: evita que parezca una caída del 100 %. Sin
 * anterior ni variación; la UI pinta "—" y las reglas dan sin-datos.
 */
export function marcarSinDato(kpi: Kpi): Kpi {
  return { ...kpi, anterior: null, variacion: null, sinDato: true };
}

/** `kpi` tal cual si hay datos en el periodo actual; si no, sin dato. */
export function kpiSiHayDatos(hayDatos: boolean, kpi: Kpi): Kpi {
  return hayDatos ? kpi : marcarSinDato(kpi);
}

/** Aplica `kpiSiHayDatos` a todos los KPI de un conjunto. */
export function kpisSiHayDatos<T extends Record<string, Kpi>>(hayDatos: boolean, kpis: T): T {
  if (hayDatos) return kpis;
  return Object.fromEntries(
    Object.entries(kpis).map(([clave, kpi]) => [clave, marcarSinDato(kpi)]),
  ) as T;
}

/** Días (inclusive) entre dos fechas "YYYY-MM-DD"; 0 si `hasta` < `desde`. */
function diasEntre(desde: string, hasta: string): number {
  if (hasta < desde) return 0;
  return Math.round((Date.parse(hasta) - Date.parse(desde)) / 86_400_000) + 1;
}

/** ¿`fecha` ("YYYY-MM-DD") es el último día de su mes? */
function esFinDeMes(fecha: string): boolean {
  return sumarDias(fecha, 1).slice(0, 7) !== fecha.slice(0, 7);
}

/**
 * Serie DENTRO del periodo `desde..hasta` (ambos incluidos). Pura y determinística.
 * - Hasta MAX_DIAS_SERIE_DIARIA días: un punto por día (x = "YYYY-MM-DD"); un día sin filas
 *   vale `valorDe([])`.
 * - Más largo: un punto por mes (x = "YYYY-MM") con solo los días del periodo; `parcial` es el
 *   último mes si `hasta` no es su último día.
 * - Solo se pintan los días dentro de `cobertura` (el histórico sincronizado): los de antes de
 *   su inicio o después de su final se omiten (no se pintan como 0 ni como una caída falsa).
 *   En mensual, el mes en que empieza la cobertura a mitad se omite (estaría incompleto) y
 *   `parcial` marca el último mes si el último día cubierto no es fin de mes.
 */
export function seriePeriodo<T extends { fecha: string }>(
  clave: string,
  etiqueta: string,
  formato: FormatoValor,
  items: readonly T[],
  desde: string,
  hasta: string,
  cobertura: { desde: string; hasta: string },
  valorDe: (delBloque: T[]) => number,
): SeriePeriodo {
  const recortaInicio = desde < cobertura.desde;
  const inicio = recortaInicio ? cobertura.desde : desde;
  const fin = hasta > cobertura.hasta ? cobertura.hasta : hasta;
  const diario = diasEntre(desde, hasta) <= MAX_DIAS_SERIE_DIARIA;
  const dentro = items.filter((i) => i.fecha >= inicio && i.fecha <= fin);
  const puntos: PuntoSerie[] = [];
  if (diario) {
    const porDia = new Map<string, T[]>();
    for (const i of dentro) {
      const l = porDia.get(i.fecha);
      if (l) l.push(i);
      else porDia.set(i.fecha, [i]);
    }
    for (let d = inicio; d <= fin; d = sumarDias(d, 1)) {
      puntos.push({ x: d, valor: valorDe(porDia.get(d) ?? []) });
    }
    return { clave, etiqueta, formato, granularidad: "dia", puntos };
  }
  const porMes = agruparPorMes(dentro);
  const meses: string[] = [];
  for (let d = inicio; d <= fin; d = sumarDias(d, 1)) {
    const m = d.slice(0, 7);
    if (meses[meses.length - 1] !== m) meses.push(m);
  }
  // Cobertura que empieza a mitad de mes: ese mes estaría incompleto.
  if (recortaInicio && !inicio.endsWith("-01")) meses.shift();
  for (const m of meses) puntos.push({ x: m, valor: valorDe(porMes.get(m) ?? []) });
  const ultimo = meses[meses.length - 1];
  const parcial = ultimo !== undefined && !esFinDeMes(fin) ? ultimo : undefined;
  return {
    clave,
    etiqueta,
    formato,
    granularidad: "mes",
    puntos,
    ...(parcial ? { parcial } : {}),
  };
}
