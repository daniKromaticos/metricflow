import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// La 0010 reescribe datos existentes: se aplica a mano sobre un esquema en el estado de la 0009.
const carpeta = join(__dirname, "migrations");
const pg = new PGlite();

const aplicar = (etiqueta: string) =>
  pg.exec(
    readFileSync(join(carpeta, `${etiqueta}.sql`), "utf8").replaceAll(
      "--> statement-breakpoint",
      "",
    ),
  );

const etiquetas: string[] = (
  JSON.parse(readFileSync(join(carpeta, "meta", "_journal.json"), "utf8")) as {
    entries: { tag: string }[];
  }
).entries.map((e) => e.tag);

let clienteId: string;

beforeAll(async () => {
  await pg.exec(`
    CREATE ROLE anon NOLOGIN;
    CREATE ROLE authenticated NOLOGIN;
    CREATE SCHEMA vault;
    CREATE TABLE vault.secrets (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), secret text NOT NULL);
  `);
  const indice = etiquetas.indexOf("0010_presets_periodo");
  expect(indice).toBeGreaterThan(0);
  for (const e of etiquetas.slice(0, indice)) await aplicar(e);

  const { rows } = await pg.query<{ id: string }>(
    `INSERT INTO clients (name, slug) VALUES ('c', 'c-0010') RETURNING id`,
  );
  clienteId = rows[0]!.id;
  // Estado de la 0009: tipos viejos.
  for (const tipo of ["historico", "actual", "anterior"]) {
    await pg.query(
      `INSERT INTO ga4_totales (client_id, tipo, desde, hasta, active_users, organic_active_users, time_zone, currency)
       VALUES ($1, $2, '2026-10-01', '2026-10-28', 10, 5, 'Europe/Madrid', 'EUR')`,
      [clienteId, tipo],
    );
    await pg.query(
      `INSERT INTO meta_ads_alcance (client_id, tipo, desde, hasta, reach, time_zone, currency, synced_at)
       VALUES ($1, $2, '2026-10-01', '2026-10-28', 10, 'Europe/Madrid', 'EUR', now())`,
      [clienteId, tipo],
    );
  }
  for (const tipo of ["actual", "anterior"]) {
    await pg.query(
      `INSERT INTO meta_ads_alcance_campana (client_id, campaign_id, tipo, desde, hasta, reach, synced_at)
       VALUES ($1, '111', $2, '2026-10-01', '2026-10-28', 3, now())`,
      [clienteId, tipo],
    );
  }
  await aplicar("0010_presets_periodo");
});

afterAll(async () => {
  await pg.close();
});

const tipos = async (tabla: string) =>
  (
    await pg.query<{ tipo: string }>(
      `SELECT tipo FROM ${tabla} WHERE client_id = $1 ORDER BY tipo`,
      [clienteId],
    )
  ).rows.map((r) => r.tipo);

describe("migración 0010: presets de periodo", () => {
  it("renombra actual/anterior a 28d:* y deja historico", async () => {
    expect(await tipos("ga4_totales")).toEqual(["28d:actual", "28d:anterior", "historico"]);
    expect(await tipos("meta_ads_alcance")).toEqual(["28d:actual", "28d:anterior", "historico"]);
    expect(await tipos("meta_ads_alcance_campana")).toEqual(["28d:actual", "28d:anterior"]);
  });

  it("conserva los datos de las filas renombradas", async () => {
    const { rows } = await pg.query<{ reach: number }>(
      `SELECT reach FROM meta_ads_alcance_campana WHERE client_id = $1 AND tipo = '28d:actual'`,
      [clienteId],
    );
    expect(rows[0]!.reach).toBe(3);
  });

  it.each([
    ["ga4_totales", "ga4_totales_tipo"],
    ["meta_ads_alcance", "meta_ads_alcance_tipo"],
    ["meta_ads_alcance_campana", "meta_ads_alcance_campana_tipo"],
  ])(
    "los CHECK de %s rechazan tipos inválidos y aceptan los nuevos",
    async (tabla, restriccion) => {
      const insertar = (tipo: string) =>
        tabla === "ga4_totales"
          ? pg.query(
              `INSERT INTO ga4_totales (client_id, tipo, desde, hasta, active_users, organic_active_users, time_zone, currency)
             VALUES ($1, $2, '2026-10-01', '2026-10-28', 1, 1, 'UTC', 'EUR')`,
              [clienteId, tipo],
            )
          : tabla === "meta_ads_alcance"
            ? pg.query(
                `INSERT INTO meta_ads_alcance (client_id, tipo, desde, hasta, reach, time_zone, currency, synced_at)
               VALUES ($1, $2, '2026-10-01', '2026-10-28', 1, 'UTC', 'EUR', now())`,
                [clienteId, tipo],
              )
            : pg.query(
                `INSERT INTO meta_ads_alcance_campana (client_id, campaign_id, tipo, desde, hasta, reach, synced_at)
               VALUES ($1, '999', $2, '2026-10-01', '2026-10-28', 1, now())`,
                [clienteId, tipo],
              );

      // 'actual' a secas ya no vale, ni un preset desconocido ni un sufijo inválido.
      for (const malo of ["actual", "anterior", "14d:actual", "7d:otro", "7d:actual:x", ""]) {
        await expect(insertar(malo), malo).rejects.toThrow(restriccion);
      }
      for (const bueno of ["7d:actual", "90d:anterior", "este_mes:actual", "mes_pasado:anterior"]) {
        await expect(insertar(bueno), bueno).resolves.toBeDefined();
      }
    },
  );

  it("solo ga4_totales y meta_ads_alcance aceptan 'historico'", async () => {
    const { rows } = await pg.query<{ c: number }>(
      `SELECT count(*)::int AS c FROM meta_ads_alcance_campana WHERE tipo = 'historico'`,
    );
    expect(rows[0]!.c).toBe(0);
    await expect(
      pg.query(
        `INSERT INTO meta_ads_alcance_campana (client_id, campaign_id, tipo, desde, hasta, reach, synced_at)
         VALUES ($1, '888', 'historico', '2026-10-01', '2026-10-28', 1, now())`,
        [clienteId],
      ),
    ).rejects.toThrow("meta_ads_alcance_campana_tipo");
  });
});
