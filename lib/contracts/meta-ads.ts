import { z } from "zod";

/**
 * Contrato de la fuente Meta Ads (Marketing API, Insights). ÚNICA fuente de verdad entre
 * lib/sources (produce), db (almacena en meta_ads_daily) y lib/rules (consume). Solo el
 * orquestador lo modifica.
 *
 * Granularidad: una fila por día × campaña (nivel campaign de Insights, time_increment=1).
 * Cualquier periodo se calcula agregando filas, salvo el ALCANCE, que no es sumable (igual
 * que los usuarios de GA4): su total por rango lo calcula Meta y viaja en `alcancePorRango`.
 *
 * Atribución: la ventana configurada en la cuenta publicitaria (no se fuerza otra).
 */

/** ID numérico de la cuenta publicitaria, SIN el prefijo "act_" (la fuente lo añade). */
export const MetaCuentaId = z.string().regex(/^\d{1,20}$/, "ID de cuenta publicitaria inválido");
export type MetaCuentaId = z.infer<typeof MetaCuentaId>;

const entero = z.number().int().nonnegative();
const importe = z.number().nonnegative().finite();

export const MetaAdsFilaDiaria = z.object({
  /** Día en la zona horaria de la cuenta publicitaria (YYYY-MM-DD). */
  fecha: z.iso.date(),
  /** ID de la campaña (campaign_id). */
  campanaId: z.string().regex(/^\d{1,30}$/),
  /** Nombre de la campaña (campaign_name) a la fecha de sincronizar. */
  campana: z.string().max(500),
  /** Objetivo de la campaña (objective), p. ej. "OUTCOME_SALES". "" si Meta no lo da. */
  objetivo: z.string().max(100),
  /** Importe gastado en la moneda de la cuenta (spend). */
  gasto: importe,
  /** Impresiones (impressions). Sumable. */
  impresiones: entero,
  /** Alcance de esta fila (reach). NO es sumable entre días ni campañas. */
  alcance: entero,
  /** Clics en el enlace (inline_link_clicks). Base de CTR y CPC. */
  clicsEnlace: entero,
  /** Compras atribuidas (acción "purchase" / offsite_conversion.fb_pixel_purchase). */
  compras: importe,
  /** Valor de las compras atribuidas (action_values de purchase), moneda de la cuenta. */
  valorCompras: importe,
  /** Clientes potenciales atribuidos (acción "lead"). */
  leads: importe,
});
export type MetaAdsFilaDiaria = z.infer<typeof MetaAdsFilaDiaria>;

/** Alcance exacto de un rango (personas únicas), calculado por Meta. */
export const MetaAlcanceRango = z
  .object({ desde: z.iso.date(), hasta: z.iso.date(), alcance: entero })
  .refine((r) => r.desde <= r.hasta, { path: ["hasta"], message: "hasta debe ser ≥ desde" });
export type MetaAlcanceRango = z.infer<typeof MetaAlcanceRango>;

export const MetaAdsSnapshot = z
  .object({
    cuentaId: MetaCuentaId,
    /** Moneda de la cuenta publicitaria (ISO 4217). */
    moneda: z.string().regex(/^[A-Z]{3}$/),
    /** Zona horaria de la cuenta (IANA), p. ej. "America/Caracas". */
    zonaHoraria: z.string().min(1),
    desde: z.iso.date(),
    hasta: z.iso.date(),
    filas: z.array(MetaAdsFilaDiaria),
    /** Alcance exacto del rango completo y de los rangos pedidos (actual, anterior…). */
    alcancePorRango: z.array(MetaAlcanceRango),
    /** Momento de la consulta (ISO 8601, UTC). */
    obtenidoEn: z.iso.datetime(),
  })
  .refine((s) => s.desde <= s.hasta, { path: ["hasta"], message: "hasta debe ser ≥ desde" })
  .refine((s) => s.filas.every((f) => f.fecha >= s.desde && f.fecha <= s.hasta), {
    path: ["filas"],
    message: "hay filas fuera del rango",
  })
  .refine((s) => new Set(s.filas.map((f) => `${f.fecha}|${f.campanaId}`)).size === s.filas.length, {
    path: ["filas"],
    message: "hay filas repetidas para la misma fecha y campaña",
  });
export type MetaAdsSnapshot = z.infer<typeof MetaAdsSnapshot>;

/** Cuenta publicitaria accesible por el usuario del sistema (para conectarla a un cliente). */
export const MetaCuentaPublicitaria = z.object({
  id: MetaCuentaId,
  nombre: z.string(),
  moneda: z.string().regex(/^[A-Z]{3}$/),
  /** Business Manager propietario, si Meta lo informa. */
  negocio: z.string().nullable(),
});
export type MetaCuentaPublicitaria = z.infer<typeof MetaCuentaPublicitaria>;

/** Consulta: rango diario + rangos de los que se quiere el alcance exacto. */
export const MetaAdsConsulta = z
  .object({
    cuentaId: MetaCuentaId,
    desde: z.iso.date(),
    hasta: z.iso.date(),
    rangosAlcance: z
      .array(
        z
          .object({ desde: z.iso.date(), hasta: z.iso.date() })
          .refine((r) => r.desde <= r.hasta, { path: ["hasta"] }),
      )
      .max(10),
  })
  .refine((c) => c.desde <= c.hasta, { path: ["hasta"], message: "hasta debe ser ≥ desde" });
export type MetaAdsConsulta = z.infer<typeof MetaAdsConsulta>;

/** Interfaz que implementa lib/sources/meta-ads.ts (y que los tests sustituyen). */
export interface FuenteMetaAds {
  listarCuentas(): Promise<MetaCuentaPublicitaria[]>;
  obtenerDiario(consulta: MetaAdsConsulta): Promise<MetaAdsSnapshot>;
}
