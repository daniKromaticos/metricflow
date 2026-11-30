import {
  type LimitesPeriodo,
  type PeriodoComparado,
  PRESET_POR_DEFECTO,
  PresetPeriodo,
  type SeleccionPeriodo,
} from "@/lib/contracts";

const MS_DIA = 86_400_000;

/**
 * Zona horaria con la que se decide qué es "hoy" y "ayer" en todo MetricFlow (periodo del
 * tablero, totales exactos guardados al sincronizar y series mensuales). Es una zona fija de
 * la agencia (DECISIONES, T-12c): todas las fuentes y el tablero usan la misma, así los
 * totales guardados en una sincronización coinciden con el periodo que se muestra.
 */
export const ZONA_HORARIA_AGENCIA = "America/Caracas";

/** "YYYY-MM-DD" (UTC) de una marca de tiempo. */
function aFecha(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function deFecha(fecha: string): number {
  return Date.parse(`${fecha}T00:00:00.000Z`);
}

/** Fecha de hoy (YYYY-MM-DD) en una zona horaria IANA; UTC si la zona no es válida. */
export function hoyEnZona(ahora: Date, zonaHoraria: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: zonaHoraria,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(ahora);
  } catch {
    return aFecha(ahora.getTime());
  }
}

/** Suma `dias` (puede ser negativo) a una fecha "YYYY-MM-DD". */
export function sumarDias(fecha: string, dias: number): string {
  return aFecha(deFecha(fecha) + dias * MS_DIA);
}

/**
 * Periodo actual y anterior, con "hoy" en la zona `zona` (por defecto la de la agencia):
 * - actual: los `dias` días COMPLETOS que terminan AYER respecto de `ahora` (hoy está
 *   incompleto y GSC/GA4 aún no lo consolidan);
 * - anterior: los mismos `dias` días inmediatamente antes del actual;
 * - mesParcial: mes (YYYY-MM) de hoy, cuyo punto en las series mensuales está incompleto.
 */
export function calcularPeriodo(
  ahora: Date,
  dias = 28,
  zona: string = ZONA_HORARIA_AGENCIA,
): PeriodoComparado {
  if (!Number.isInteger(dias) || dias < 1) {
    throw new Error("diasPeriodo debe ser un entero positivo.");
  }
  const hoy = hoyEnZona(ahora, zona);
  const hasta = sumarDias(hoy, -1);
  const desde = sumarDias(hasta, -(dias - 1));
  const anteriorHasta = sumarDias(desde, -1);
  const anteriorDesde = sumarDias(anteriorHasta, -(dias - 1));
  return { desde, hasta, anteriorDesde, anteriorHasta, mesParcial: hoy.slice(0, 7) };
}

/**
 * Los `cantidad` últimos meses (YYYY-MM) terminando en el mes de hoy en `zona`, del más
 * antiguo al actual.
 */
export function ultimosMeses(
  ahora: Date,
  cantidad = 12,
  zona: string = ZONA_HORARIA_AGENCIA,
): string[] {
  const [anio, mes] = hoyEnZona(ahora, zona).split("-").map(Number) as [number, number];
  const meses: string[] = [];
  for (let i = cantidad - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(anio, mes - 1 - i, 1));
    meses.push(d.toISOString().slice(0, 7));
  }
  return meses;
}

/** ¿La fecha cae dentro del rango cerrado [desde, hasta]? (comparación léxica de ISO). */
export function enRango(fecha: string, desde: string, hasta: string): boolean {
  return fecha >= desde && fecha <= hasta;
}

/** Último día (1..31) del mes "YYYY-MM". */
function diasDelMes(anioMes: string): number {
  const [anio, mes] = anioMes.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(anio, mes, 0)).getUTCDate();
}

/** Mes "YYYY-MM" desplazado `delta` meses. */
function moverMes(anioMes: string, delta: number): string {
  const [anio, mes] = anioMes.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(anio, mes - 1 + delta, 1)).toISOString().slice(0, 7);
}

/**
 * Periodo comparado de un preset del filtro global (definición en lib/contracts/tablero.ts,
 * PresetPeriodo). Todos terminan AYER en `zona` (por defecto la de la agencia).
 */
export function calcularPeriodoPreset(
  ahora: Date,
  preset: PresetPeriodo,
  zona: string = ZONA_HORARIA_AGENCIA,
): PeriodoComparado {
  switch (preset) {
    case "7d":
      return { ...calcularPeriodo(ahora, 7, zona), preset };
    case "28d":
      return { ...calcularPeriodo(ahora, 28, zona), preset };
    case "90d":
      return { ...calcularPeriodo(ahora, 90, zona), preset };
    case "este_mes": {
      const hoy = hoyEnZona(ahora, zona);
      const hasta = sumarDias(hoy, -1);
      const mes = hasta.slice(0, 7);
      const dias = Number(hasta.slice(8, 10));
      const mesPrevio = moverMes(mes, -1);
      const anteriorDesde = `${mesPrevio}-01`;
      const anteriorHasta = sumarDias(anteriorDesde, Math.min(dias, diasDelMes(mesPrevio)) - 1);
      return {
        preset,
        desde: `${mes}-01`,
        hasta,
        anteriorDesde,
        anteriorHasta,
        mesParcial: hoy.slice(0, 7),
      };
    }
    case "mes_pasado": {
      const hoy = hoyEnZona(ahora, zona);
      const mes = moverMes(sumarDias(hoy, -1).slice(0, 7), -1);
      const previo = moverMes(mes, -1);
      return {
        preset,
        desde: `${mes}-01`,
        hasta: `${mes}-${String(diasDelMes(mes)).padStart(2, "0")}`,
        anteriorDesde: `${previo}-01`,
        anteriorHasta: `${previo}-${String(diasDelMes(previo)).padStart(2, "0")}`,
        mesParcial: hoy.slice(0, 7),
      };
    }
  }
}

/**
 * Los periodos de TODOS los presets, en el orden de PresetPeriodo. Lo usan las
 * sincronizaciones para pedir las cifras no sumables exactas (usuarios GA4, alcance Meta) del
 * actual y el anterior de cada preset, y rangoDelTablero para cubrir el más antiguo.
 */
export function periodosDeTodosLosPresets(
  ahora: Date,
  zona: string = ZONA_HORARIA_AGENCIA,
): { preset: PresetPeriodo; periodo: PeriodoComparado }[] {
  return PresetPeriodo.options.map((preset) => ({
    preset,
    periodo: calcularPeriodoPreset(ahora, preset, zona),
  }));
}

/** ¿Es una fecha "YYYY-MM-DD" real del calendario? */
function fechaValida(fecha: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(fecha) && aFecha(deFecha(fecha)) === fecha;
}

/**
 * Fechas elegibles en el calendario: `minimo` = primer día de la serie de 12 meses
 * (`${ultimosMeses(ahora, 12)[0]}-01`) y `maximo` = ayer en `zona`.
 */
export function limitesDelPeriodo(
  ahora: Date,
  zona: string = ZONA_HORARIA_AGENCIA,
): LimitesPeriodo {
  return {
    minimo: `${ultimosMeses(ahora, 12, zona)[0]}-01`,
    maximo: sumarDias(hoyEnZona(ahora, zona), -1),
  };
}

/**
 * Periodo comparado de un rango personalizado. NUNCA lanza: recorta cada fecha a
 * [minimo, maximo] (ver `limitesDelPeriodo`), invierte desde/hasta si vienen al revés y el
 * anterior son los mismos N días justo antes. Sin `preset`, con `personalizado: true`. Si una
 * fecha no es válida, devuelve el preset por defecto.
 */
export function calcularPeriodoPersonalizado(
  ahora: Date,
  desde: string,
  hasta: string,
  zona: string = ZONA_HORARIA_AGENCIA,
): PeriodoComparado {
  if (!fechaValida(desde) || !fechaValida(hasta)) {
    return calcularPeriodoPreset(ahora, PRESET_POR_DEFECTO, zona);
  }
  const { minimo, maximo } = limitesDelPeriodo(ahora, zona);
  const recortar = (f: string) => (f < minimo ? minimo : f > maximo ? maximo : f);
  const a = recortar(desde);
  const b = recortar(hasta);
  const [d, h] = a <= b ? [a, b] : [b, a];
  const dias = Math.round((deFecha(h) - deFecha(d)) / MS_DIA) + 1;
  const anteriorHasta = sumarDias(d, -1);
  const anteriorDesde = sumarDias(anteriorHasta, -(dias - 1));
  return {
    personalizado: true,
    desde: d,
    hasta: h,
    anteriorDesde,
    anteriorHasta,
    mesParcial: hoyEnZona(ahora, zona).slice(0, 7),
  };
}

/** Periodo de una selección del filtro global; sin selección, el preset por defecto. */
export function resolverPeriodo(
  ahora: Date,
  seleccion?: SeleccionPeriodo,
  zona: string = ZONA_HORARIA_AGENCIA,
): PeriodoComparado {
  if (seleccion?.tipo === "personalizado") {
    return calcularPeriodoPersonalizado(ahora, seleccion.desde, seleccion.hasta, zona);
  }
  return calcularPeriodoPreset(ahora, seleccion?.preset ?? PRESET_POR_DEFECTO, zona);
}
