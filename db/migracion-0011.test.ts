import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// La 0011 añade el embudo a ga4_daily y borra el total 'historico': se aplica a mano sobre un
// esquema en el estado de la 0010.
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

const insertarDiaria = (dia: string, extra = "") =>
  pg.query(
    `INSERT INTO ga4_daily (client_id, date, channel, campaign, sessions, active_users, new_users, engaged_sessions, key_events, transactions, revenue, engagement_seconds, currency${extra ? ", " + extra.split("=")[0] : ""})
     VALUES ($1, $2, 'Direct', '(not set)', 10, 5, 3, 4, 1, 1, 12.5, 30, 'EUR'${extra ? ", " + extra.split("=")[1] : ""})`,
    [clienteId, dia],
  );

beforeAll(async () => {
  await pg.exec(`
    CREATE ROLE anon NOLOGIN;
    CREATE ROLE authenticated NOLOGIN;
    CREATE SCHEMA vault;
    CREATE TABLE vault.secrets (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), secret text NOT NULL);
  `);
  const indice = etiquetas.indexOf("0011_ga4_embudo");
  expect(indice).toBeGreaterThan(0);
  for (const e of etiquetas.slice(0, indice)) await aplicar(e);

  const { rows } = await pg.query<{ id: string }>(
    `INSERT INTO clients (name, slug) VALUES ('c', 'c-0011') RETURNING id`,
  );
  clienteId = rows[0]!.id;
  for (const dia of ["2026-11-01", "2026-11-02"]) await insertarDiaria(dia);
  for (const tipo of ["historico", "28d:actual", "28d:anterior"]) {
    await pg.query(
      `INSERT INTO ga4_totales (client_id, tipo, desde, hasta, active_users, organic_active_users, time_zone, currency)
       VALUES ($1, $2, '2026-10-01', '2026-10-28', 10, 5, 'Europe/Madrid', 'EUR')`,
      [clienteId, tipo],
    );
  }
  await aplicar("0011_ga4_embudo");
});

afterAll(async () => {
  await pg.close();
});

describe("migración 0011: embudo de GA4", () => {
  it("las filas existentes quedan con el embudo en 0 y conservan el resto", async () => {
    const { rows } = await pg.query<Record<string, number>>(
      `SELECT item_views, add_to_carts, add_to_wishlists, begin_checkouts, sessions
       FROM ga4_daily WHERE client_id = $1`,
      [clienteId],
    );
    expect(rows).toHaveLength(2);
    for (const r of rows) {
      expect(r).toMatchObject({
        item_views: 0,
        add_to_carts: 0,
        add_to_wishlists: 0,
        begin_checkouts: 0,
        sessions: 10,
      });
    }
  });

  it("borra el total 'historico' y conserva los de los presets", async () => {
    const { rows } = await pg.query<{ tipo: string }>(
      `SELECT tipo FROM ga4_totales WHERE client_id = $1 ORDER BY tipo`,
      [clienteId],
    );
    expect(rows.map((r) => r.tipo)).toEqual(["28d:actual", "28d:anterior"]);
  });

  it.each(["item_views", "add_to_carts", "add_to_wishlists", "begin_checkouts"])(
    "rechaza %s negativo y acepta positivo",
    async (columna) => {
      await expect(insertarDiaria("2026-11-03", `${columna}=-1`)).rejects.toThrow(
        "ga4_daily_embudo_no_negativos",
      );
      await expect(
        insertarDiaria(`2026-12-${columna.length}`, `${columna}=5`),
      ).resolves.toBeDefined();
    },
  );
});
