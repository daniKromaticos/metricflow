import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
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

// --- Fuentes de datos por cliente ---

export const dataSourceKind = pgEnum("data_source_kind", ["ga4", "algolia", "demo"]);

/** Configuración no secreta por tipo de fuente. La key de Algolia va en Vault (`secretId`). */
export type DataSourceConfig =
  | { kind: "ga4"; propertyId: string }
  | { kind: "algolia"; appId: string; indexName: string; region: "us" | "de" }
  | { kind: "demo"; escenario: string };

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
    ...timestamps,
  },
  (t) => [
    unique("data_sources_cliente_tipo").on(t.clientId, t.kind),
    // coalesce: sin la clave `kind`, la comparación da NULL y un CHECK con NULL pasa.
    check(
      "data_sources_config_coincide",
      sql`coalesce(${t.config}->>'kind' = ${t.kind}::text, false)`,
    ),
    check(
      "data_sources_secreto_solo_algolia",
      sql`(${t.kind} = 'algolia') = (${t.secretId} IS NOT NULL)`,
    ),
  ],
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
