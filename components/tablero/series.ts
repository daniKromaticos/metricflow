import type { SerieMensual, SeriePeriodo } from "@/lib/contracts";
import { formatearFechaCorta, formatearMes } from "./formato";

/** Fila de un gráfico: `x` es la clave estable, `etiqueta` lo que se muestra y el resto son valores por serie. */
export type FilaGrafico = { x: string; etiqueta: string } & Record<string, string | number>;

/** Reordena series mensuales (formato del contrato) en filas por mes, listas para Recharts. */
export function filasDeSeriesMensuales(series: SerieMensual[]): FilaGrafico[] {
  const meses = [...new Set(series.flatMap((s) => s.puntos.map((p) => p.mes)))].sort();
  return meses.map((mes) => {
    const fila: FilaGrafico = { x: mes, etiqueta: formatearMes(mes) };
    for (const serie of series) {
      const punto = serie.puntos.find((p) => p.mes === mes);
      if (punto) fila[serie.clave] = punto.valor;
    }
    return fila;
  });
}

/** Interés de Google Trends (por fecha y término) en filas por fecha. */
export function filasDeInteres(
  interes: { fecha: string; valores: Record<string, number> }[],
  terminos: string[],
): FilaGrafico[] {
  return interes.map(({ fecha, valores }) => {
    const fila: FilaGrafico = { x: fecha, etiqueta: formatearFechaCorta(fecha) };
    for (const termino of terminos) {
      const valor = valores[termino];
      if (valor !== undefined) fila[termino] = valor;
    }
    return fila;
  });
}

/** Reordena series del periodo (por día o por mes) en filas, con la etiqueta según su granularidad. */
export function filasDeSeriesPeriodo(series: SeriePeriodo[]): FilaGrafico[] {
  const claves = [...new Set(series.flatMap((s) => s.puntos.map((p) => p.x)))].sort();
  return claves.map((x) => {
    const granularidad = series.find((s) => s.puntos.some((p) => p.x === x))?.granularidad ?? "mes";
    const fila: FilaGrafico = {
      x,
      etiqueta: granularidad === "dia" ? formatearFechaCorta(x) : formatearMes(x),
    };
    for (const serie of series) {
      const punto = serie.puntos.find((p) => p.x === x);
      if (punto) fila[serie.clave] = punto.valor;
    }
    return fila;
  });
}
