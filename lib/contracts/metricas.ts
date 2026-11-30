import { z } from "zod";
import { FormatoValor, PeriodoComparado } from "./tablero";

/**
 * Métricas de un cliente en un periodo frente al anterior: la ENTRADA del motor de reglas
 * (lib/rules/evaluate.ts) y, más adelante, del reporte con IA. Las produce lib/rules/metrics.ts
 * a partir del TableroCliente COMPLETO (antes del recorte por permisos de lib/tablero.ts), así
 * las cifras de las reglas son exactamente las que se ven en el tablero.
 *
 * Solo el orquestador modifica este contrato.
 */

/** Fuente de la que sale una métrica (coincide con las secciones del tablero). */
export const FuenteMetrica = z.enum(["gsc", "ga4", "geo", "metaAds"]);
export type FuenteMetrica = z.infer<typeof FuenteMetrica>;

/**
 * Id estable de cada métrica: `<fuente>.<nombre>`. Nunca se renombra (las reglas y los
 * reportes guardados lo citan). Las marcadas "derivada" no están en el tablero: se calculan
 * a partir de sus KPI.
 */
export const MetricaId = z.enum([
  // Search Console
  "gsc.clics",
  "gsc.impresiones",
  "gsc.ctr",
  "gsc.posicion",
  // GA4
  "ga4.usuarios",
  "ga4.sesiones",
  "ga4.sesionesOrganicas",
  "ga4.conversiones",
  "ga4.ingresos",
  "ga4.tiempoInteraccionMedio",
  "ga4.tasaConversion", // derivada: conversiones / sesiones (0..1)
  "ga4.proporcionOrganica", // derivada: sesiones orgánicas / sesiones (0..1)
  // GEO
  "geo.visibilidad",
  "geo.cuotaDeVoz",
  // Meta Ads
  "metaAds.gasto",
  "metaAds.impresiones",
  "metaAds.alcance",
  "metaAds.clicsEnlace",
  "metaAds.ctr",
  "metaAds.cpm",
  "metaAds.compras",
  "metaAds.valorCompras",
  "metaAds.roas",
  "metaAds.costePorCompra",
  "metaAds.frecuencia", // derivada: impresiones / alcance
]);
export type MetricaId = z.infer<typeof MetricaId>;

/**
 * Valor de una métrica en el periodo actual y en el anterior.
 * - valor null: no se puede calcular en el actual (divisor 0, KPI sinDato).
 * - anterior null: no hay periodo anterior (sin datos o no cubierto por la sync).
 * - variacion = (valor − anterior) / anterior; null si alguno es null o anterior = 0.
 * - diferencia = valor − anterior (útil para ratios y posición: "+2,3 puestos", "−5 pp");
 *   null si alguno es null.
 * Nunca NaN ni Infinity.
 */
export const ValorMetrica = z.object({
  fuente: FuenteMetrica,
  formato: FormatoValor,
  /** true si un valor menor es mejor (posición, coste por compra, CPM). */
  mejorSiBaja: z.boolean(),
  valor: z.number().finite().nullable(),
  anterior: z.number().finite().nullable(),
  variacion: z.number().finite().nullable(),
  diferencia: z.number().finite().nullable(),
});
export type ValorMetrica = z.infer<typeof ValorMetrica>;

export const Metrics = z.object({
  cliente: z.object({ slug: z.string().min(1) }),
  periodo: PeriodoComparado,
  /** Fuentes con datos en el tablero; las demás no aportan métricas. */
  fuentes: z.array(FuenteMetrica),
  /** Solo las métricas de las fuentes conectadas (una fuente ausente no aporta claves). */
  metricas: z.partialRecord(MetricaId, ValorMetrica),
  /** Moneda de cada fuente con importes (ISO 4217), para redactar mensajes. */
  monedas: z.object({
    ga4: z.string().regex(/^[A-Z]{3}$/).nullable(),
    metaAds: z.string().regex(/^[A-Z]{3}$/).nullable(),
  }),
});
export type Metrics = z.infer<typeof Metrics>;
