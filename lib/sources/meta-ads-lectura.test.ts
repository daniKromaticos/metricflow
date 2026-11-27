import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { leerSnapshotMetaAds } from "./meta-ads-lectura";

const pg = new PGlite();
const baseDeDatos = drizzle(pg, { schema });

beforeAll(async () => {
  await pg.exec(`
    CREATE ROLE anon NOLOGIN;
    CREATE ROLE authenticated NOLOGIN;
    CREATE SCHEMA vault;
    CREATE TABLE vault.secrets (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), secret text NOT NULL);
  `);
  await migrate(baseDeDatos, { migrationsFolder: join(__dirname, "../../db/migrations") });
});
afterAll(async () => {
  await pg.close();
});

const SYNC = new Date("2026-11-26T10:00:00Z");

let contador = 0;
async function nuevoCliente(opciones: { meta?: boolean; habilitada?: boolean } = {}) {
  const { meta = true, habilitada = true } = opciones;
  const slug = `meta-lectura-${++contador}`;
  const [cliente] = await baseDeDatos
    .insert(schema.clients)
    .values({ name: slug, slug })
    .returning();
  if (meta) {
    await baseDeDatos.insert(schema.dataSources).values({
      clientId: cliente!.id,
      kind: "meta_ads",
      config: { kind: "meta_ads", adAccountId: "1234567890" },
      enabled: habilitada,
      lastSyncedAt: SYNC,
    });
  }
  return cliente!.id;
}

const alcance = (clientId: string, tipo: string, desde: string, hasta: string, reach: number) => ({
  clientId,
  tipo,
  desde,
  hasta,
  reach,
  timeZone: "America/Caracas",
  currency: "USD",
  syncedAt: SYNC,
});

async function sembrar(clientId: string) {
  await baseDeDatos.insert(schema.metaAdsDaily).values(
    [
      ["2026-11-02", "222"],
      ["2026-11-01", "333"],
      ["2026-11-01", "111"],
    ].map(([date, campaignId]) => ({
      clientId,
      date: date!,
      campaignId: campaignId!,
      campaignName: `Camp ${campaignId}`,
      objective: "OUTCOME_SALES",
      spend: 12.5,
      impressions: 100,
      reach: 80,
      linkClicks: 5,
      purchases: 1.5,
      purchaseValue: 40.25,
      leads: 2,
      currency: "USD",
    })),
  );
  await baseDeDatos
    .insert(schema.metaAdsAlcance)
    .values([
      alcance(clientId, "historico", "2025-12-01", "2026-11-26", 9000),
      alcance(clientId, "actual", "2026-10-29", "2026-11-25", 3000),
      alcance(clientId, "anterior", "2026-10-01", "2026-10-28", 2500),
    ]);
}

describe("leerSnapshotMetaAds", () => {
  it("null si no hay fuente Meta Ads", async () => {
    const clientId = await nuevoCliente({ meta: false });
    expect(await leerSnapshotMetaAds({ clientId, baseDeDatos })).toBeNull();
  });

  it("null si la fuente está deshabilitada", async () => {
    const clientId = await nuevoCliente({ habilitada: false });
    await sembrar(clientId);
    expect(await leerSnapshotMetaAds({ clientId, baseDeDatos })).toBeNull();
  });

  it("null sin fila histórico", async () => {
    const clientId = await nuevoCliente();
    expect(await leerSnapshotMetaAds({ clientId, baseDeDatos })).toBeNull();
  });

  it("reconstruye un snapshot válido ordenado, con las 3 filas de alcance", async () => {
    const clientId = await nuevoCliente();
    await sembrar(clientId);
    const r = await leerSnapshotMetaAds({ clientId, baseDeDatos });
    expect(r?.ultimaSincronizacion?.toISOString()).toBe(SYNC.toISOString());
    const s = r!.snapshot;
    expect(s).toMatchObject({
      cuentaId: "1234567890",
      moneda: "USD",
      zonaHoraria: "America/Caracas",
      desde: "2025-12-01",
      hasta: "2026-11-26",
      obtenidoEn: SYNC.toISOString(),
    });
    expect(s.filas.map((f) => `${f.fecha}|${f.campanaId}`)).toEqual([
      "2026-11-01|111",
      "2026-11-01|333",
      "2026-11-02|222",
    ]);
    expect(s.filas[0]).toMatchObject({ gasto: 12.5, compras: 1.5, valorCompras: 40.25, leads: 2 });
    expect(s.alcancePorRango).toHaveLength(3);
    expect(s.alcancePorRango).toContainEqual({
      desde: "2026-10-29",
      hasta: "2026-11-25",
      alcance: 3000,
    });
  });

  it("datos guardados que no cumplen el contrato: null (y se registra)", async () => {
    const clientId = await nuevoCliente();
    await sembrar(clientId);
    // Una fila fuera del rango del histórico no entra; se corrompe el histórico a hasta < desde
    // vía moneda inválida no permitida por CHECK, así que se usa una zona horaria vacía.
    await baseDeDatos
      .update(schema.metaAdsAlcance)
      .set({ timeZone: "" })
      .where(eq(schema.metaAdsAlcance.clientId, clientId));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await leerSnapshotMetaAds({ clientId, baseDeDatos })).toBeNull();
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});
