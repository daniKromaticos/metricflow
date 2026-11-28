import { z } from "zod";

/**
 * Contrato de Google Trends. Google no tiene una API pública estable (la oficial está en
 * alfa con acceso restringido): la fuente real está por decidir (ver TABLERO). La fuente
 * demo produce exactamente esta forma. Solo el orquestador lo modifica.
 *
 * Los valores de interés son RELATIVOS (0-100) dentro de la misma consulta: no se pueden
 * comparar entre consultas distintas ni sumar.
 */

const interes = z.number().int().min(0).max(100);

/** Términos comparados (Trends admite hasta 5 por consulta). */
export const TrendsTerminos = z.array(z.string().min(1).max(100)).min(1).max(5);

/** Un punto de la serie: interés de cada término en esa fecha (semana o día). */
export const TrendsPunto = z.object({
  fecha: z.iso.date(),
  valores: z.record(z.string(), interes),
});

export const TrendsRelacionada = z.object({
  /** Término al que se refiere. */
  termino: z.string().min(1),
  consulta: z.string().min(1).max(200),
  /** "top": las más buscadas (valor 0-100). "en-alza": las que más crecen (valor = % de crecimiento). */
  tipo: z.enum(["top", "en-alza"]),
  valor: z.number().nonnegative().finite(),
  /** En "en-alza", Trends marca como "Breakout" los crecimientos de más del 5000 %. */
  explosiva: z.boolean().default(false),
});
export type TrendsRelacionada = z.infer<typeof TrendsRelacionada>;

export const TrendsRegion = z.object({
  termino: z.string().min(1),
  /** Nombre visible de la región (p. ej. "Buenos Aires", "Lisboa"). */
  region: z.string().min(1),
  /** Código ISO 3166-2 si lo hay (p. ej. "AR-B", "PT-11"). */
  codigo: z.string().optional(),
  interes,
});
export type TrendsRegion = z.infer<typeof TrendsRegion>;

export const TrendsSnapshot = z
  .object({
    terminos: TrendsTerminos,
    /** País o región de la consulta (ISO 3166-1/2, p. ej. "AR", "PT"); "" = todo el mundo. */
    geo: z.string().max(10),
    desde: z.iso.date(),
    hasta: z.iso.date(),
    interes: z.array(TrendsPunto),
    relacionadas: z.array(TrendsRelacionada),
    regiones: z.array(TrendsRegion),
    obtenidoEn: z.iso.datetime(),
  })
  .refine((s) => s.desde <= s.hasta, { path: ["hasta"], message: "hasta debe ser ≥ desde" })
  .refine(
    (s) => s.interes.every((p) => Object.keys(p.valores).every((t) => s.terminos.includes(t))),
    { path: ["interes"], message: "hay valores de términos que no están en terminos" },
  );
export type TrendsSnapshot = z.infer<typeof TrendsSnapshot>;
