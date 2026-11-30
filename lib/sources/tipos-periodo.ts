import { periodosDeTodosLosPresets } from "@/lib/rules/periodos";

export type RangoPorTipo = { tipo: string; desde: string; hasta: string };

/**
 * Los tipos '<preset>:actual' y '<preset>:anterior' de todos los presets con su rango, en el
 * orden de PresetPeriodo. Sin 'historico' (cada fuente lo calcula con su inicio y su "hoy").
 */
export function rangosDeTodosLosPresets(ahora: Date): RangoPorTipo[] {
  return periodosDeTodosLosPresets(ahora).flatMap(({ preset, periodo }) => [
    { tipo: `${preset}:actual`, desde: periodo.desde, hasta: periodo.hasta },
    { tipo: `${preset}:anterior`, desde: periodo.anteriorDesde, hasta: periodo.anteriorHasta },
  ]);
}

/** Quita rangos repetidos (mismo desde/hasta) conservando el orden. */
export function rangosUnicos<T extends { desde: string; hasta: string }>(rangos: T[]): T[] {
  const vistos = new Map<string, T>();
  for (const r of rangos) {
    const clave = `${r.desde}|${r.hasta}`;
    if (!vistos.has(clave)) vistos.set(clave, r);
  }
  return [...vistos.values()];
}
