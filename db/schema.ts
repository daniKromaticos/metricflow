import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  customType,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

/*
 * Reglas del schema (ver CLAUDE.md):
 * - TODA tabla lleva `.enableRLS()` y ninguna política: la publishable key no lee nada.
 *   El servidor entra con DATABASE_URL (rol postgres), que salta RLS. Lo verifica db/schema.test.ts.
 * - Ningún secreto en estas tablas: las API keys de clientes viven en Supabase Vault
 *   y aquí solo se guarda su `secret_id`. Un trigger (migración 0001) borra el secreto
 *   al borrar o rotar la fuente.
 * - `updated_at` lo escribe Drizzle ($onUpdate): los UPDATE por SQL crudo no lo tocan.
 */

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

// --- Clientes de la agencia ---

export const clients = pgTable(
  "clients",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [check("clients_slug_formato", sql`${t.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`)],
).enableRLS();

// --- Logo de cada cliente (co-branding del workspace) ---

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => "bytea",
});

/** Tamaño máximo del logo de un cliente, en bytes (lo comprueba también la BD). */
export const LOGO_MAX_BYTES = 256 * 1024;

/**
 * Logo del cliente, en tabla aparte para que las consultas de `clients` no arrastren la
 * imagen. Solo PNG, JPEG o WebP: nunca SVG (puede llevar scripts). Se sirve por una ruta
 * de la app que comprueba el acceso al workspace, no por una URL pública.
 */
export const clientLogos = pgTable(
  "client_logos",
  {
    clientId: uuid("client_id")
      .primaryKey()
      .references(() => clients.id, { onDelete: "cascade" }),
    data: bytea("data").notNull(),
    mime: text("mime").notNull(),
    ...timestamps,
  },
  (t) => [
    check("client_logos_mime", sql`${t.mime} IN ('image/png', 'image/jpeg', 'image/webp')`),
    check(
      "client_logos_tamano",
      sql`octet_length(${t.data}) > 0 AND octet_length(${t.data}) <= ${sql.raw(String(LOGO_MAX_BYTES))}`,
    ),
  ],
).enableRLS();

// --- Usuarios y permisos (lib/contracts/acceso.ts) ---

export const rolUsuario = pgEnum("rol_usuario", ["admin", "equipo", "cliente"]);

/**
 * Perfil de acceso de cada cuenta de Supabase Auth. lib/dal.ts lo lee en CADA request:
 * desactivar a alguien corta su acceso en la siguiente petición.
 * `id` = auth.users.id (sin FK: Drizzle no gestiona el schema `auth`).
 * Los emails de ALLOWED_EMAILS entran como admin aunque no tengan fila (arranque).
 */
export const usuarios = pgTable(
  "usuarios",
  {
    id: uuid("id").primaryKey(),
    email: text("email").notNull().unique(),
    rol: rolUsuario("rol").notNull(),
    // Solo para rol cliente: su único workspace. Borrar el cliente borra sus usuarios.
    clientId: uuid("client_id").references(() => clients.id, { onDelete: "cascade" }),
    // Solo para rol cliente: secciones permitidas (SeccionTablero).
    secciones: text("secciones")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    activo: boolean("activo").notNull().default(true),
    // Email del admin que lo invitó (auditoría).
    invitadoPor: text("invitado_por"),
    // Cuándo vio (o cerró) el tour de bienvenida. NULL = aún no: al cliente se le muestra.
    tourVistoEn: timestamp("tour_visto_en", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    check("usuarios_email_minusculas", sql`${t.email} = lower(${t.email})`),
    check(
      "usuarios_cliente_si_rol_cliente",
      sql`(${t.rol} = 'cliente') = (${t.clientId} IS NOT NULL)`,
    ),
    check(
      "usuarios_secciones_validas",
      sql`${t.secciones} <@ ARRAY['resumen','seo','trafico','anuncios','tendencias','geo','reportes']::text[]`,
    ),
    check(
      "usuarios_secciones_segun_rol",
      sql`CASE WHEN ${t.rol} = 'cliente' THEN cardinality(${t.secciones}) >= 1 ELSE cardinality(${t.secciones}) = 0 END`,
    ),
    index("usuarios_cliente").on(t.clientId),
  ],
).enableRLS();

/**
 * Workspaces ADICIONALES de un usuario cliente (DECISIONES 2026-12-04 c). El principal sigue
 * en usuarios.client_id; aquí van los demás, nunca el principal (lo garantiza lib/admin). Solo
 * para rol cliente: al cambiar de rol se vacían. Borrar el usuario o el cliente borra la fila.
 */
export const usuariosClientes = pgTable(
  "usuarios_clientes",
  {
    usuarioId: uuid("usuario_id")
      .notNull()
      .references(() => usuarios.id, { onDelete: "cascade" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.usuarioId, t.clientId] }),
    index("usuarios_clientes_cliente").on(t.clientId),
  ],
).enableRLS();

// --- Fuentes de datos por cliente ---

export const dataSourceKind = pgEnum("data_source_kind", ["ga4", "algolia", "demo", "meta_ads"]);

/** Configuración no secreta por tipo de fuente. La key de Algolia va en Vault (`secretId`). */
export type DataSourceConfig =
  | { kind: "ga4"; propertyId: string }
  | { kind: "algolia"; appId: string; indexName: string; region: "us" | "de" }
  | { kind: "demo"; escenario: string }
  // ID numérico de la cuenta publicitaria, sin "act_". Token: el de la agencia (env) o, si la
  // fuente tiene secretId, la credencial propia del cliente en Vault (CredencialMetaCliente).
  | { kind: "meta_ads"; adAccountId: string };

export const dataSources = pgTable(
  "data_sources",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    kind: dataSourceKind("kind").notNull(),
    config: jsonb("config").$type<DataSourceConfig>().notNull(),
    // Referencia a vault.secrets(id). Sin FK: Drizzle no gestiona el schema `vault`.
    // Único: si dos fuentes compartieran secreto, borrar una destruiría el de la otra.
    secretId: uuid("secret_id").unique(),
    enabled: boolean("enabled").notNull().default(true),
    // Estado de la última sincronización (lib/sources/*-sync.ts).
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    // Mensaje para el equipo (en español, sin secretos). Null si la última fue bien.
    lastSyncError: text("last_sync_error"),
    ...timestamps,
  },
  (t) => [
    unique("data_sources_cliente_tipo").on(t.clientId, t.kind),
    // coalesce: sin la clave `kind`, la comparación da NULL y un CHECK con NULL pasa.
    check(
      "data_sources_config_coincide",
      sql`coalesce(${t.config}->>'kind' = ${t.kind}::text, false)`,
    ),
    // Algolia siempre lleva secreto; Meta Ads, opcional (credencial propia del cliente,
    // DECISIONES 2026-12-04 b); el resto, nunca.
    check(
      "data_sources_secreto_por_tipo",
      sql`CASE ${t.kind} WHEN 'algolia' THEN ${t.secretId} IS NOT NULL WHEN 'meta_ads' THEN true ELSE ${t.secretId} IS NULL END`,
    ),
  ],
).enableRLS();

// --- GA4: totales no sumables y páginas (se reemplazan en cada sincronización) ---

/**
 * Usuarios activos exactos de un rango, calculados por GA4 (no se derivan de ga4_daily).
 * Una fila por cliente y tipo:
 * - `historico`: rango completo guardado en ga4_daily (su `desde` marca hasta dónde llega
 *   el histórico; la sync rellena si es posterior al inicio de las series del tablero).
 * - `<preset>:actual` / `<preset>:anterior`: periodo de cada PresetPeriodo y su anterior en el
 *   momento de sincronizar.
 */
export const ga4Totales = pgTable(
  "ga4_totales",
  {
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    tipo: text("tipo").notNull(),
    desde: date("desde").notNull(),
    hasta: date("hasta").notNull(),
    activeUsers: integer("active_users").notNull(),
    organicActiveUsers: integer("organic_active_users").notNull(),
    // Zona horaria IANA de la propiedad al sincronizar.
    timeZone: text("time_zone").notNull(),
    // Moneda de la propiedad (ISO 4217) al sincronizar.
    currency: text("currency").notNull(),
    syncedAt: timestamp("synced_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.clientId, t.tipo] }),
    check("ga4_totales_moneda", sql`${t.currency} ~ '^[A-Z]{3}$'`),
    check(
      "ga4_totales_tipo",
      sql`${t.tipo} = 'historico' OR ${t.tipo} ~ '^(7d|28d|90d|este_mes|mes_pasado):(actual|anterior)$'`,
    ),
    check("ga4_totales_rango", sql`${t.desde} <= ${t.hasta}`),
    check("ga4_totales_no_negativos", sql`${t.activeUsers} >= 0 AND ${t.organicActiveUsers} >= 0`),
  ],
).enableRLS();

/** Páginas más visitadas (top 100) del periodo actual del tablero al sincronizar. */
export const ga4Paginas = pgTable(
  "ga4_paginas",
  {
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    path: text("path").notNull(),
    title: text("title").notNull(),
    desde: date("desde").notNull(),
    hasta: date("hasta").notNull(),
    views: integer("views").notNull(),
    activeUsers: integer("active_users").notNull(),
    engagementSeconds: doublePrecision("engagement_seconds").notNull(),
    syncedAt: timestamp("synced_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.clientId, t.path] }),
    check("ga4_paginas_rango", sql`${t.desde} <= ${t.hasta}`),
    check(
      "ga4_paginas_no_negativos",
      sql`${t.views} >= 0 AND ${t.activeUsers} >= 0 AND ${t.engagementSeconds} >= 0`,
    ),
  ],
).enableRLS();

// --- Meta Ads (Marketing API, Insights) ---

/** Una fila por cliente × día × campaña (ver lib/contracts/meta-ads.ts). */
export const metaAdsDaily = pgTable(
  "meta_ads_daily",
  {
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    campaignId: text("campaign_id").notNull(),
    campaignName: text("campaign_name").notNull(),
    objective: text("objective").notNull(),
    spend: numeric("spend", { precision: 14, scale: 2, mode: "number" }).notNull(),
    impressions: integer("impressions").notNull(),
    // Alcance de esta fila: NO sumable entre filas (ver contrato).
    reach: integer("reach").notNull(),
    linkClicks: integer("link_clicks").notNull(),
    purchases: doublePrecision("purchases").notNull(),
    purchaseValue: numeric("purchase_value", { precision: 14, scale: 2, mode: "number" }).notNull(),
    leads: doublePrecision("leads").notNull(),
    // Columnas de la tabla de campañas (0009). Default 0/'' para filas previas a la migración:
    // la próxima sync completa las rellena.
    clicks: integer("clicks").notNull().default(0),
    landingPageViews: integer("landing_page_views").notNull().default(0),
    igProfileVisits: integer("ig_profile_visits").notNull().default(0),
    results: doublePrecision("results").notNull().default(0),
    // Indicador crudo de Meta (results[0].indicator); '' si no hay.
    resultIndicator: text("result_indicator").notNull().default(""),
    // Moneda de la cuenta publicitaria al sincronizar (ISO 4217).
    currency: text("currency").notNull(),
    syncedAt: timestamp("synced_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.clientId, t.date, t.campaignId] }),
    check(
      "meta_ads_daily_no_negativos",
      sql`${t.spend} >= 0 AND ${t.impressions} >= 0 AND ${t.reach} >= 0 AND ${t.linkClicks} >= 0 AND ${t.purchases} >= 0 AND ${t.purchaseValue} >= 0 AND ${t.leads} >= 0`,
    ),
    check(
      "meta_ads_daily_no_negativos_tabla",
      sql`${t.clicks} >= 0 AND ${t.landingPageViews} >= 0 AND ${t.igProfileVisits} >= 0 AND ${t.results} >= 0`,
    ),
    check("meta_ads_daily_indicador", sql`length(${t.resultIndicator}) <= 200`),
    check("meta_ads_daily_moneda", sql`${t.currency} ~ '^[A-Z]{3}$'`),
  ],
).enableRLS();

/**
 * Alcance exacto por rango (personas únicas), calculado por Meta. Mismo esquema que
 * ga4_totales: tipo 'historico' (rango completo guardado) y '<preset>:actual|anterior'
 * por cada PresetPeriodo (lib/contracts/tablero.ts).
 */
export const metaAdsAlcance = pgTable(
  "meta_ads_alcance",
  {
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    tipo: text("tipo").notNull(),
    desde: date("desde").notNull(),
    hasta: date("hasta").notNull(),
    reach: integer("reach").notNull(),
    // Zona horaria IANA y moneda de la cuenta al sincronizar.
    timeZone: text("time_zone").notNull(),
    currency: text("currency").notNull(),
    syncedAt: timestamp("synced_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.clientId, t.tipo] }),
    check(
      "meta_ads_alcance_tipo",
      sql`${t.tipo} = 'historico' OR ${t.tipo} ~ '^(7d|28d|90d|este_mes|mes_pasado):(actual|anterior)$'`,
    ),
    check("meta_ads_alcance_rango", sql`${t.desde} <= ${t.hasta}`),
    check("meta_ads_alcance_no_negativo", sql`${t.reach} >= 0`),
    check("meta_ads_alcance_moneda", sql`${t.currency} ~ '^[A-Z]{3}$'`),
  ],
).enableRLS();

/**
 * Campañas de la cuenta al sincronizar (estado y presupuesto). Se reemplaza entera en cada
 * sync. budget_amount en unidades de la moneda (no céntimos); NULL si budget_type = 'conjuntos'.
 */
export const metaAdsCampaigns = pgTable(
  "meta_ads_campaigns",
  {
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    campaignId: text("campaign_id").notNull(),
    name: text("name").notNull(),
    status: text("status").notNull(),
    budgetType: text("budget_type").notNull(),
    budgetAmount: numeric("budget_amount", { precision: 14, scale: 2, mode: "number" }),
    currency: text("currency").notNull(),
    syncedAt: timestamp("synced_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.clientId, t.campaignId] }),
    check(
      "meta_ads_campaigns_estado",
      sql`${t.status} IN ('activa', 'en_pausa', 'archivada', 'con_problemas', 'otro')`,
    ),
    check(
      "meta_ads_campaigns_presupuesto",
      sql`(${t.budgetType} IN ('diario', 'total') AND ${t.budgetAmount} >= 0) OR (${t.budgetType} = 'conjuntos' AND ${t.budgetAmount} IS NULL)`,
    ),
    check("meta_ads_campaigns_moneda", sql`${t.currency} ~ '^[A-Z]{3}$'`),
  ],
).enableRLS();

/** Alcance exacto por campaña y rango (tipo '<preset>:actual'). Se reemplaza en cada sync. */
export const metaAdsAlcanceCampana = pgTable(
  "meta_ads_alcance_campana",
  {
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    campaignId: text("campaign_id").notNull(),
    tipo: text("tipo").notNull(),
    desde: date("desde").notNull(),
    hasta: date("hasta").notNull(),
    reach: integer("reach").notNull(),
    syncedAt: timestamp("synced_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.clientId, t.campaignId, t.tipo] }),
    check(
      "meta_ads_alcance_campana_tipo",
      sql`${t.tipo} ~ '^(7d|28d|90d|este_mes|mes_pasado):(actual|anterior)$'`,
    ),
    check("meta_ads_alcance_campana_rango", sql`${t.desde} <= ${t.hasta}`),
    check("meta_ads_alcance_campana_no_negativo", sql`${t.reach} >= 0`),
  ],
).enableRLS();

/**
 * Totales por anuncio y rango (tipo '<preset>:actual'; Insights level=ad sin time_increment).
 * Se reemplaza entera en cada sync. gasto en unidades de la moneda de la cuenta.
 */
export const metaAdsAnunciosPeriodo = pgTable(
  "meta_ads_anuncios_periodo",
  {
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    tipo: text("tipo").notNull(),
    adId: text("ad_id").notNull(),
    adName: text("ad_name").notNull(),
    adsetName: text("adset_name").notNull(),
    campaignId: text("campaign_id").notNull(),
    desde: date("desde").notNull(),
    hasta: date("hasta").notNull(),
    spend: numeric("spend", { precision: 14, scale: 2, mode: "number" }).notNull(),
    impressions: integer("impressions").notNull(),
    reach: integer("reach").notNull(),
    linkClicks: integer("link_clicks").notNull(),
    clicks: integer("clicks").notNull(),
    purchases: numeric("purchases", { precision: 14, scale: 2, mode: "number" }).notNull(),
    purchaseValue: numeric("purchase_value", { precision: 14, scale: 2, mode: "number" }).notNull(),
    results: numeric("results", { precision: 14, scale: 2, mode: "number" }).notNull(),
    resultIndicator: text("result_indicator").notNull(),
    syncedAt: timestamp("synced_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.clientId, t.tipo, t.adId] }),
    check(
      "meta_ads_anuncios_periodo_tipo",
      sql`${t.tipo} ~ '^(7d|28d|90d|este_mes|mes_pasado):(actual|anterior)$'`,
    ),
    check("meta_ads_anuncios_periodo_rango", sql`${t.desde} <= ${t.hasta}`),
    check(
      "meta_ads_anuncios_periodo_no_negativo",
      sql`${t.spend} >= 0 AND ${t.impressions} >= 0 AND ${t.reach} >= 0 AND ${t.linkClicks} >= 0 AND ${t.clicks} >= 0 AND ${t.purchases} >= 0 AND ${t.purchaseValue} >= 0 AND ${t.results} >= 0`,
    ),
  ],
).enableRLS();

/**
 * Datos del anuncio al sincronizar (nombre, estado y miniatura firmada de Meta, que caduca).
 * Se reemplaza entera en cada sync. Un anuncio sin fila aquí (archivado o eliminado) no tiene miniatura.
 */
export const metaAdsAnuncios = pgTable(
  "meta_ads_anuncios",
  {
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    adId: text("ad_id").notNull(),
    name: text("name").notNull(),
    campaignId: text("campaign_id").notNull(),
    status: text("status").notNull(),
    thumbnailUrl: text("thumbnail_url"),
    thumbnailUrlLarge: text("thumbnail_url_large"),
    instagramUrl: text("instagram_url"),
    facebookUrl: text("facebook_url"),
    previewUrl: text("preview_url"),
    syncedAt: timestamp("synced_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.clientId, t.adId] }),
    check(
      "meta_ads_anuncios_estado",
      sql`${t.status} IN ('activa', 'en_pausa', 'archivada', 'con_problemas', 'otro')`,
    ),
  ],
).enableRLS();

/**
 * Histórico diario por anuncio (DECISIONES 2026-12-04): una fila por cliente × día × anuncio
 * con actividad, en una ventana móvil de DIAS_HISTORICO_ANUNCIOS (120) días hasta ayer. La
 * sync purga los días anteriores a la ventana. Los nombres van en la fila: los anuncios
 * archivados no vuelven en /ads. Alcance del día: NO sumable.
 */
export const metaAdsAnunciosDiario = pgTable(
  "meta_ads_anuncios_diario",
  {
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    adId: text("ad_id").notNull(),
    adName: text("ad_name").notNull(),
    adsetName: text("adset_name").notNull(),
    campaignId: text("campaign_id").notNull(),
    spend: numeric("spend", { precision: 14, scale: 2, mode: "number" }).notNull(),
    impressions: integer("impressions").notNull(),
    reach: integer("reach").notNull(),
    linkClicks: integer("link_clicks").notNull(),
    clicks: integer("clicks").notNull(),
    purchases: numeric("purchases", { precision: 14, scale: 2, mode: "number" }).notNull(),
    purchaseValue: numeric("purchase_value", { precision: 14, scale: 2, mode: "number" }).notNull(),
    results: numeric("results", { precision: 14, scale: 2, mode: "number" }).notNull(),
    resultIndicator: text("result_indicator").notNull(),
    syncedAt: timestamp("synced_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.clientId, t.date, t.adId] }),
    check(
      "meta_ads_anuncios_diario_no_negativo",
      sql`${t.spend} >= 0 AND ${t.impressions} >= 0 AND ${t.reach} >= 0 AND ${t.linkClicks} >= 0 AND ${t.clicks} >= 0 AND ${t.purchases} >= 0 AND ${t.purchaseValue} >= 0 AND ${t.results} >= 0`,
    ),
    check("meta_ads_anuncios_diario_indicador", sql`length(${t.resultIndicator}) <= 200`),
  ],
).enableRLS();

/**
 * Días cubiertos por meta_ads_anuncios_diario para cada cliente (todos los días del rango se
 * pidieron a Meta: un día sin filas = sin actividad). Sin fila = sin histórico diario.
 */
export const metaAdsAnunciosDiarioCobertura = pgTable(
  "meta_ads_anuncios_diario_cobertura",
  {
    clientId: uuid("client_id")
      .primaryKey()
      .references(() => clients.id, { onDelete: "cascade" }),
    desde: date("desde").notNull(),
    hasta: date("hasta").notNull(),
    syncedAt: timestamp("synced_at", { withTimezone: true }).notNull(),
  },
  (t) => [check("meta_ads_anuncios_diario_cobertura_rango", sql`${t.desde} <= ${t.hasta}`)],
).enableRLS();

// --- Reportes generados por IA ---

export const reportStatus = pgEnum("report_status", ["pending", "completed", "failed"]);

export const reports = pgTable(
  "reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    periodStart: date("period_start").notNull(),
    periodEnd: date("period_end").notNull(),
    status: reportStatus("status").notNull().default("pending"),
    // Contenido validado por el contrato Report (lib/contracts, T-06). Null hasta completarse.
    content: jsonb("content"),
    error: text("error"),
    // Control de costo (T-41).
    model: text("model"),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    costUsd: numeric("cost_usd", { precision: 10, scale: 6 }),
    // Email del usuario de la allowlist que lo pidió.
    createdBy: text("created_by").notNull(),
    ...timestamps,
  },
  (t) => [
    index("reports_cliente_fecha").on(t.clientId, t.createdAt.desc()),
    check("reports_periodo_valido", sql`${t.periodStart} <= ${t.periodEnd}`),
    check(
      "reports_costo_no_negativo",
      sql`coalesce(${t.inputTokens}, 0) >= 0 AND coalesce(${t.outputTokens}, 0) >= 0 AND coalesce(${t.costUsd}, 0) >= 0`,
    ),
    check(
      "reports_contenido_si_completado",
      sql`(${t.status} = 'completed') = (${t.content} IS NOT NULL)`,
    ),
  ],
).enableRLS();

// --- Umbrales de reglas por cliente ---

export const clientRuleSettings = pgTable(
  "client_rule_settings",
  {
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    // Id estable de la regla en lib/rules/catalog.ts (T-30).
    ruleId: text("rule_id").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    // Sobrescrituras de umbrales; las valida el catálogo de reglas, no la base.
    thresholds: jsonb("thresholds").$type<Record<string, number>>().notNull().default({}),
    updatedBy: text("updated_by"),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.clientId, t.ruleId] })],
).enableRLS();

// --- Datos de GA4: una fila por cliente × día × canal × campaña (contrato Ga4FilaDiaria) ---

export const ga4Daily = pgTable(
  "ga4_daily",
  {
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    channel: text("channel").notNull(),
    campaign: text("campaign").notNull(),
    sessions: integer("sessions").notNull(),
    // Usuarios activos de esta fila: no sumables entre filas (ver lib/contracts/ga4.ts).
    activeUsers: integer("active_users").notNull(),
    newUsers: integer("new_users").notNull(),
    engagedSessions: integer("engaged_sessions").notNull(),
    keyEvents: doublePrecision("key_events").notNull(),
    transactions: integer("transactions").notNull(),
    // Puede ser negativo: los reembolsos de GA4 restan ingresos (ver lib/contracts/ga4.ts).
    revenue: numeric("revenue", { precision: 14, scale: 2, mode: "number" }).notNull(),
    // Tiempo de interacción total en segundos (userEngagementDuration). Sumable.
    engagementSeconds: doublePrecision("engagement_seconds").notNull().default(0),
    // Embudo de ecommerce: número de eventos view_item, add_to_cart, add_to_wishlist y
    // begin_checkout (ver lib/contracts/ga4.ts). Sumables.
    itemViews: integer("item_views").notNull().default(0),
    addToCarts: integer("add_to_carts").notNull().default(0),
    addToWishlists: integer("add_to_wishlists").notNull().default(0),
    beginCheckouts: integer("begin_checkouts").notNull().default(0),
    // Moneda de la propiedad al sincronizar (ISO 4217).
    currency: text("currency").notNull(),
    syncedAt: timestamp("synced_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.clientId, t.date, t.channel, t.campaign] }),
    check(
      "ga4_daily_no_negativos",
      sql`${t.sessions} >= 0 AND ${t.activeUsers} >= 0 AND ${t.newUsers} >= 0 AND ${t.engagedSessions} >= 0 AND ${t.keyEvents} >= 0 AND ${t.transactions} >= 0 AND ${t.engagementSeconds} >= 0`,
    ),
    check("ga4_daily_moneda", sql`${t.currency} ~ '^[A-Z]{3}$'`),
    check(
      "ga4_daily_embudo_no_negativos",
      sql`${t.itemViews} >= 0 AND ${t.addToCarts} >= 0 AND ${t.addToWishlists} >= 0 AND ${t.beginCheckouts} >= 0`,
    ),
  ],
).enableRLS();
