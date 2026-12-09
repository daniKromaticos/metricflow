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
export const MetaEstadoCampana = z.enum([
  "activa",
  "en_pausa",
  "archivada",
  "con_problemas",
  "otro",
]);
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

const idMeta = z.string().regex(/^\d{1,30}$/);

/**
 * URL de una miniatura de Meta: https, sin credenciales, de fbcdn.net (CDN de Meta) y como
 * mucho 2048 caracteres. Llega al navegador del cliente: un host cualquiera le filtraría la IP.
 */
export const UrlMiniaturaMeta = z
  .url({ protocol: /^https$/ })
  .max(2048)
  .refine(
    (valor) => {
      const u = new URL(valor);
      return (
        u.username === "" &&
        u.password === "" &&
        (u.hostname === "fbcdn.net" || u.hostname.endsWith(".fbcdn.net"))
      );
    },
    { message: "la miniatura debe ser una URL de fbcdn.net sin credenciales" },
  );

/** Hosts permitidos en los enlaces a la publicación de un anuncio. */
const HOSTS_PUBLICACION_META = new Set([
  "facebook.com",
  "www.facebook.com",
  "m.facebook.com",
  "instagram.com",
  "www.instagram.com",
  "fb.me",
]);

/**
 * Enlace a la publicación de un anuncio (Facebook, Instagram o la vista previa fb.me): https,
 * sin credenciales y SOLO de esos hosts. Se abre en otra pestaña desde el navegador del
 * cliente: un host cualquiera sería un enlace de phishing con apariencia de dato propio.
 */
export const UrlPublicacionMeta = z
  .url({ protocol: /^https$/ })
  .max(2048)
  .refine(
    (valor) => {
      const u = new URL(valor);
      return u.username === "" && u.password === "" && HOSTS_PUBLICACION_META.has(u.hostname);
    },
    { message: "el enlace debe ser de facebook.com, instagram.com o fb.me, sin credenciales" },
  );

/**
 * Enlaces a la publicación de un anuncio (null = Meta no lo da):
 * - `instagram`: creative.instagram_permalink_url;
 * - `facebook`: https://www.facebook.com/<effective_object_story_id> (id "página_post");
 * - `vistaPrevia`: preview_shareable_link (fb.me), funciona aunque el post no esté publicado.
 */
export const EnlacesAnuncio = z.object({
  instagram: UrlPublicacionMeta.nullable(),
  facebook: UrlPublicacionMeta.nullable(),
  vistaPrevia: UrlPublicacionMeta.nullable(),
});
export type EnlacesAnuncio = z.infer<typeof EnlacesAnuncio>;

/**
 * Totales de UN anuncio en UN rango (Insights level=ad, sin time_increment: el alcance es el
 * exacto del rango). Solo se piden los rangos actuales de los presets (rangosAlcanceCampanas):
 * no hay serie diaria por anuncio (DECISIONES 2026-12-02). La fuente omite los anuncios sin
 * impresiones ni gasto en el rango. Compras y resultados: mismo criterio que MetaAdsFilaDiaria.
 */
export const MetaAnuncioPeriodo = z
  .object({
    /** ID del anuncio (ad_id). */
    anuncioId: idMeta,
    /** Nombre del anuncio (ad_name) a la fecha de sincronizar. */
    anuncio: z.string().max(500),
    /** Nombre del conjunto de anuncios (adset_name). */
    conjunto: z.string().max(500),
    campanaId: idMeta,
    desde: z.iso.date(),
    hasta: z.iso.date(),
    gasto: importe,
    impresiones: entero,
    /** Alcance exacto del anuncio en el rango (no sumable). */
    alcance: entero,
    clicsEnlace: entero,
    clics: entero,
    compras: importe,
    valorCompras: importe,
    resultados: importe,
    /** results[0].indicator; "" si no hay. La etiqueta la decide lib/rules. */
    tipoResultado: z.string().max(200),
  })
  .refine((r) => r.desde <= r.hasta, { path: ["hasta"], message: "hasta debe ser ≥ desde" });
export type MetaAnuncioPeriodo = z.infer<typeof MetaAnuncioPeriodo>;

/**
 * Datos del anuncio al sincronizar (/act_X/ads filtrado por id; `?ids=` está obsoleto desde
 * v26.0). `miniatura`: creative.thumbnail_url, URL FIRMADA de Meta (fbcdn.net) que caduca: se
 * renueva en cada sincronización; null si Meta no la da. Un anuncio que aparece en Insights
 * pero no en /ads (archivado o eliminado) no tiene entrada aquí.
 */
export const MetaAnuncio = z.object({
  anuncioId: idMeta,
  nombre: z.string().max(500),
  campanaId: idMeta,
  /** effective_status normalizado (ADSET_PAUSED y CAMPAIGN_PAUSED → en_pausa). */
  estado: MetaEstadoCampana,
  miniatura: UrlMiniaturaMeta.nullable(),
  /**
   * Misma creatividad a 600×600 (creative.thumbnail_width(600).thumbnail_height(600)), para la
   * vista ampliada al pasar el cursor. Pesa hasta ~0,5 MB: la UI solo la carga al abrirla.
   * null si Meta no la da. Opcional para snapshots previos (ausente = null).
   */
  miniaturaGrande: UrlMiniaturaMeta.nullable().default(null),
  /** Enlaces a la publicación. Opcional para snapshots previos (ausente = todos null). */
  enlaces: EnlacesAnuncio.default({ instagram: null, facebook: null, vistaPrevia: null }),
});
export type MetaAnuncio = z.infer<typeof MetaAnuncio>;

/**
 * Histórico diario por anuncio (DECISIONES 2026-12-04): ventana MÓVIL de
 * DIAS_HISTORICO_ANUNCIOS días hasta ayer, para filtrar la tabla de anuncios por un rango
 * personalizado de hasta MAX_DIAS_RANGO_ANUNCIOS días Y compararlo con su periodo anterior
 * (60 + 60 = 120). Lo más antiguo se purga en cada sync.
 */
export const DIAS_HISTORICO_ANUNCIOS = 120;
/** Duración máxima (días, inclusive) de un rango con tabla por anuncio desde el diario. */
export const MAX_DIAS_RANGO_ANUNCIOS = 60;

/**
 * Una fila por día × anuncio (Insights level=ad, time_increment=1). La fuente omite los días
 * sin impresiones ni gasto. Los nombres van en la fila (no en meta_ads_anuncios) porque un
 * anuncio archivado o eliminado no vuelve en /ads y su nombre solo llega por Insights.
 * Compras y resultados: mismo criterio que MetaAdsFilaDiaria.
 */
export const MetaAnuncioDiario = z.object({
  fecha: z.iso.date(),
  anuncioId: idMeta,
  /** ad_name a la fecha de sincronizar. */
  anuncio: z.string().max(500),
  /** adset_name a la fecha de sincronizar. */
  conjunto: z.string().max(500),
  campanaId: idMeta,
  gasto: importe,
  impresiones: entero,
  /** Alcance de ESE día: NO sumable entre días (un rango no tiene alcance por anuncio). */
  alcance: entero,
  clicsEnlace: entero,
  clics: entero,
  compras: importe,
  valorCompras: importe,
  resultados: importe,
  /** results[0].indicator; "" si no hay. La etiqueta la decide lib/rules. */
  tipoResultado: z.string().max(200),
});
export type MetaAnuncioDiario = z.infer<typeof MetaAnuncioDiario>;

/**
 * Rango de días cubierto por el histórico diario por anuncio: TODOS los días entre desde y
 * hasta se pidieron a Meta (un día sin filas = sin actividad, no un hueco). La sync lo persiste.
 */
export const RangoFechas = z
  .object({ desde: z.iso.date(), hasta: z.iso.date() })
  .refine((r) => r.desde <= r.hasta, { path: ["hasta"], message: "hasta debe ser ≥ desde" });
export type RangoFechas = z.infer<typeof RangoFechas>;

/** Días entre dos fechas YYYY-MM-DD, ambas incluidas. */
export function diasInclusive(desde: string, hasta: string): number {
  return Math.round((Date.parse(hasta) - Date.parse(desde)) / 86_400_000) + 1;
}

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
    /**
     * Totales por anuncio de los rangos de rangosAlcanceCampanas (los actuales de los presets).
     * Opcional para snapshots previos (ausente = []).
     */
    anunciosPorRango: z.array(MetaAnuncioPeriodo).default([]),
    /**
     * Datos (nombre, estado, miniatura) de los anuncios de anunciosPorRango y de
     * anunciosDiario. Ausente = [].
     */
    anuncios: z.array(MetaAnuncio).default([]),
    /** Histórico diario por anuncio dentro de coberturaAnunciosDiario. Ausente = []. */
    anunciosDiario: z.array(MetaAnuncioDiario).default([]),
    /**
     * Días cubiertos por anunciosDiario (null = sin histórico diario: aún no se sincronizó con
     * este código). Al leer de la base, la cobertura persistida; al consultar a Meta, el rango
     * pedido en rangoAnunciosDiario. Ausente = null.
     */
    coberturaAnunciosDiario: RangoFechas.nullable().default(null),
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
  })
  .refine(
    (s) =>
      new Set(s.anunciosPorRango.map((a) => `${a.anuncioId}|${a.desde}|${a.hasta}`)).size ===
      s.anunciosPorRango.length,
    { path: ["anunciosPorRango"], message: "hay anuncios repetidos en el mismo rango" },
  )
  .refine(
    (s) =>
      new Set(s.anunciosDiario.map((a) => `${a.fecha}|${a.anuncioId}`)).size ===
      s.anunciosDiario.length,
    { path: ["anunciosDiario"], message: "hay filas repetidas para la misma fecha y anuncio" },
  )
  .refine(
    (s) => {
      const c = s.coberturaAnunciosDiario;
      if (c === null) return s.anunciosDiario.length === 0;
      return s.anunciosDiario.every((a) => a.fecha >= c.desde && a.fecha <= c.hasta);
    },
    { path: ["anunciosDiario"], message: "hay filas diarias de anuncios fuera de la cobertura" },
  );
export type MetaAdsSnapshot = z.infer<typeof MetaAdsSnapshot>;

/**
 * De dónde sale el token con el que se lee la cuenta de un cliente (DECISIONES 2026-12-04 b):
 * - `agencia`: el usuario del sistema de Kromáticos (META_SYSTEM_USER_TOKEN), el caso normal;
 * - `cliente`: un token propio del cliente (otra app de Meta), guardado en Supabase Vault.
 */
export const OrigenCredencialMeta = z.enum(["agencia", "cliente"]);
export type OrigenCredencialMeta = z.infer<typeof OrigenCredencialMeta>;

/**
 * Credencial propia de un cliente. Es un SECRETO: va a Vault como JSON y nunca vuelve a la UI,
 * a los logs ni a una URL (salvo appsecret_proof, que es un HMAC y no revela nada).
 * - `token`: token de acceso de Meta con ads_read (idealmente de un usuario del sistema del
 *   Business Manager del cliente, sin caducidad).
 * - `appSecret`: secreto de la app del cliente (32 hex), solo si su app exige appsecret_proof
 *   (HMAC-SHA256 del token con el secreto). Ausente = no se envía appsecret_proof.
 */
export const CredencialMetaCliente = z.object({
  token: z
    .string()
    .trim()
    .min(20, "El token de Meta es demasiado corto.")
    .max(1000, "El token de Meta es demasiado largo.")
    .regex(/^[A-Za-z0-9_\-|.]+$/, "El token de Meta tiene caracteres no válidos."),
  appSecret: z
    .string()
    .trim()
    .regex(/^[a-f0-9]{32}$/, "El secreto de la app debe tener 32 caracteres hexadecimales.")
    .optional(),
});
export type CredencialMetaCliente = z.infer<typeof CredencialMetaCliente>;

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
    /**
     * Rangos de los que se quiere el alcance exacto POR CAMPAÑA (el actual de cada preset).
     * Son también los rangos de los totales POR ANUNCIO (anunciosPorRango).
     */
    rangosAlcanceCampanas: z
      .array(
        z
          .object({ desde: z.iso.date(), hasta: z.iso.date() })
          .refine((r) => r.desde <= r.hasta, { path: ["hasta"] }),
      )
      .max(5)
      .default([]),
    /**
     * Si viene, la fuente pide también el diario por anuncio (level=ad, time_increment=1) de
     * este rango (como mucho DIAS_HISTORICO_ANUNCIOS días) y lo devuelve en anunciosDiario, con
     * coberturaAnunciosDiario = este rango. Ausente = sin diario por anuncio.
     */
    rangoAnunciosDiario: RangoFechas.refine(
      (r) => diasInclusive(r.desde, r.hasta) <= DIAS_HISTORICO_ANUNCIOS,
      { path: ["desde"], message: "el diario por anuncio admite como mucho 120 días" },
    ).optional(),
  })
  .refine((c) => c.desde <= c.hasta, { path: ["hasta"], message: "hasta debe ser ≥ desde" });
/** Entrada (rangosAlcanceCampanas es opcional para quien llama; la fuente aplica el default). */
export type MetaAdsConsulta = z.input<typeof MetaAdsConsulta>;

/** Interfaz que implementa lib/sources/meta-ads.ts (y que los tests sustituyen). */
export interface FuenteMetaAds {
  listarCuentas(): Promise<MetaCuentaPublicitaria[]>;
  obtenerDiario(consulta: MetaAdsConsulta): Promise<MetaAdsSnapshot>;
}
