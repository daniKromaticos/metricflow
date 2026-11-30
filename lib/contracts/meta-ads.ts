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
  /** Todos los clics (clicks), no solo los del enlace. Sumable. Base del «CTR (todos)». */
  clics: entero,
  /** Visitas a la página de destino (acción landing_page_view). Sumable. */
  visitasPaginaDestino: entero,
  /** Visitas al perfil de Instagram (campo instagram_profile_visits; ausente = 0). Sumable. */
  visitasPerfilInstagram: entero,
  /**
   * Resultados según la configuración de la campaña (campo `results` de Insights, valor de
   * results[0].values[0]). Sumable por día. 0 si Meta no informa resultado.
   */
  resultados: importe,
  /**
   * Indicador del resultado tal como lo da Meta (results[0].indicator), p. ej.
   * "actions:omni_landing_page_view" o "profile_visit_view". "" si no hay. Datos de una
   * fuente externa: la etiqueta legible la decide lib/rules con una lista cerrada.
   */
  tipoResultado: z.string().max(200),
});
export type MetaAdsFilaDiaria = z.infer<typeof MetaAdsFilaDiaria>;

/**
 * Estado de entrega de la campaña, normalizado desde effective_status:
 * ACTIVE → activa · PAUSED/CAMPAIGN_PAUSED → en_pausa · ARCHIVED/DELETED → archivada ·
 * WITH_ISSUES/DISAPPROVED → con_problemas · el resto (IN_PROCESS, PENDING_REVIEW…) → otro.
 */
export const MetaEstadoCampana = z.enum(["activa", "en_pausa", "archivada", "con_problemas", "otro"]);
export type MetaEstadoCampana = z.infer<typeof MetaEstadoCampana>;

/**
 * Presupuesto de la campaña en UNIDADES DE LA MONEDA de la cuenta (la fuente convierte desde
 * la unidad menor que da Meta). "conjuntos": la campaña no tiene presupuesto propio y lo
 * reparten sus conjuntos de anuncios (Meta: «Con el presupuesto del conjunto de anuncios»).
 */
export const MetaPresupuesto = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("diario"), importe }),
  z.object({ tipo: z.literal("total"), importe }),
  z.object({ tipo: z.literal("conjuntos") }),
]);
export type MetaPresupuesto = z.infer<typeof MetaPresupuesto>;

/** Campaña de la cuenta en el momento de sincronizar (endpoint /campaigns). */
export const MetaCampana = z.object({
  campanaId: z.string().regex(/^\d{1,30}$/),
  nombre: z.string().max(500),
  estado: MetaEstadoCampana,
  presupuesto: MetaPresupuesto,
});
export type MetaCampana = z.infer<typeof MetaCampana>;

/** Alcance exacto de UNA campaña en un rango (personas únicas, calculado por Meta). */
export const MetaAlcanceCampana = z
  .object({
    campanaId: z.string().regex(/^\d{1,30}$/),
    desde: z.iso.date(),
    hasta: z.iso.date(),
    alcance: entero,
  })
  .refine((r) => r.desde <= r.hasta, { path: ["hasta"], message: "hasta debe ser ≥ desde" });
export type MetaAlcanceCampana = z.infer<typeof MetaAlcanceCampana>;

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
    /** Campañas de la cuenta (no eliminadas) con su estado y presupuesto al sincronizar. */
    campanas: z.array(MetaCampana),
    /** Alcance exacto por campaña de los rangos pedidos en rangosAlcanceCampanas. */
    alcancePorCampana: z.array(MetaAlcanceCampana),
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
      .max(12),
    /** Rangos de los que se quiere el alcance exacto POR CAMPAÑA (el actual de cada preset). */
    rangosAlcanceCampanas: z
      .array(
        z
          .object({ desde: z.iso.date(), hasta: z.iso.date() })
          .refine((r) => r.desde <= r.hasta, { path: ["hasta"] }),
      )
      .max(5)
      .default([]),
  })
  .refine((c) => c.desde <= c.hasta, { path: ["hasta"], message: "hasta debe ser ≥ desde" });
/** Entrada (rangosAlcanceCampanas es opcional para quien llama; la fuente aplica el default). */
export type MetaAdsConsulta = z.input<typeof MetaAdsConsulta>;

/** Interfaz que implementa lib/sources/meta-ads.ts (y que los tests sustituyen). */
export interface FuenteMetaAds {
  listarCuentas(): Promise<MetaCuentaPublicitaria[]>;
  obtenerDiario(consulta: MetaAdsConsulta): Promise<MetaAdsSnapshot>;
}
