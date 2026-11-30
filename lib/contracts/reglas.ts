import { z } from "zod";
import { FuenteMetrica, MetricaId } from "./metricas";

/**
 * Resultado del motor de reglas determinístico (lib/rules/evaluate.ts): la evidencia que
 * consumen el panel de alertas (T-31) y el reporte con IA (T-41), que solo puede citar
 * reglas por `ruleId` y cifras de `evidencia` (la verificación compara contra esto).
 *
 * Solo el orquestador modifica este contrato.
 */

/**
 * Id estable de una regla: `<fuente>.<nombre-kebab>`, p. ej. "ga4.caida-sesiones".
 * Nunca se renombra: lo guardan client_rule_settings.rule_id y los reportes.
 */
export const RuleId = z
  .string()
  .regex(/^(gsc|ga4|geo|metaAds)\.[a-z0-9]+(-[a-z0-9]+)*$/, "id de regla inválido");
export type RuleId = z.infer<typeof RuleId>;

/** Qué tipo de hallazgo describe la regla. */
export const CategoriaRegla = z.enum(["alerta", "oportunidad"]);
export type CategoriaRegla = z.infer<typeof CategoriaRegla>;

/** info < aviso < critico. Una oportunidad siempre es "info". */
export const Severidad = z.enum(["info", "aviso", "critico"]);
export type Severidad = z.infer<typeof Severidad>;

/**
 * - disparada: la condición se cumple.
 * - ok: hay datos suficientes y la condición no se cumple.
 * - sin-datos: falta la fuente, la métrica o el volumen mínimo para opinar.
 * - desactivada: el cliente la apagó en client_rule_settings.
 */
export const EstadoRegla = z.enum(["disparada", "ok", "sin-datos", "desactivada"]);
export type EstadoRegla = z.infer<typeof EstadoRegla>;

/** Cifra exacta que respalda el resultado (copiada de Metrics, sin redondear). */
export const EvidenciaRegla = z.object({
  metrica: MetricaId,
  valor: z.number().finite().nullable(),
  anterior: z.number().finite().nullable(),
  variacion: z.number().finite().nullable(),
  diferencia: z.number().finite().nullable(),
});
export type EvidenciaRegla = z.infer<typeof EvidenciaRegla>;

export const RuleResult = z.object({
  ruleId: RuleId,
  fuente: FuenteMetrica,
  categoria: CategoriaRegla,
  estado: EstadoRegla,
  /** null salvo si estado = "disparada". */
  severidad: Severidad.nullable(),
  /** Título corto y fijo de la regla, p. ej. "Caída de sesiones". */
  titulo: z.string().min(1),
  /**
   * Frase determinística en español con las cifras, p. ej. "Las sesiones bajaron un 32 %
   * (de 4.210 a 2.863)". Vacía si estado ≠ "disparada".
   */
  mensaje: z.string(),
  evidencia: z.array(EvidenciaRegla),
  /** Umbrales efectivos con los que se evaluó (por defecto + sobrescrituras del cliente). */
  umbrales: z.record(z.string(), z.number().finite()),
});
export type RuleResult = z.infer<typeof RuleResult>;

/**
 * Ajuste de una regla para un cliente: una fila de client_rule_settings. Las claves de
 * `umbrales` las valida el catálogo (cada regla declara las suyas); una sobrescritura inválida
 * no rompe la evaluación: se ignora y se usan los umbrales por defecto.
 */
export const AjusteRegla = z.object({
  ruleId: RuleId,
  activa: z.boolean(),
  umbrales: z.record(z.string(), z.number().finite()),
});
export type AjusteRegla = z.infer<typeof AjusteRegla>;
