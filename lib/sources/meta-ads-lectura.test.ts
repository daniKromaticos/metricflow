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
      alcance(clientId, "28d:actual", "2026-10-29", "2026-11-25", 3000),
      alcance(clientId, "28d:anterior", "2026-10-01", "2026-10-28", 2500),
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

  it("devuelve los alcances de todos los presets sin rangos repetidos y por campaña", async () => {
    const clientId = await nuevoCliente();
    await sembrar(clientId);
    await baseDeDatos.insert(schema.metaAdsAlcance).values([
      alcance(clientId, "7d:actual", "2026-11-19", "2026-11-25", 1000),
      // Mismo rango que 28d:actual: sale una sola vez.
      alcance(clientId, "este_mes:actual", "2026-10-29", "2026-11-25", 3000),
    ]);
    const base = {
      clientId,
      campaignId: "111",
      desde: "2026-10-29",
      hasta: "2026-11-25",
      reach: 700,
      syncedAt: SYNC,
    };
    await baseDeDatos.insert(schema.metaAdsAlcanceCampana).values([
      { ...base, tipo: "28d:actual" },
      { ...base, tipo: "este_mes:actual" },
      { ...base, tipo: "7d:actual", desde: "2026-11-19", hasta: "2026-11-25", reach: 300 },
    ]);
    const s = (await leerSnapshotMetaAds({ clientId, baseDeDatos }))!.snapshot;
    expect(s.alcancePorRango).toHaveLength(4);
    expect(s.alcancePorRango).toContainEqual({
      desde: "2026-11-19",
      hasta: "2026-11-25",
      alcance: 1000,
    });
    expect(s.alcancePorCampana).toHaveLength(2);
    expect(s.alcancePorCampana).toContainEqual({
      campanaId: "111",
      desde: "2026-11-19",
      hasta: "2026-11-25",
      alcance: 300,
    });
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

describe("leerSnapshotMetaAds: tabla de campañas", () => {
  it("tablas nuevas vacías (cliente sin re-sincronizar): arrays vacíos y columnas por defecto", async () => {
    const clientId = await nuevoCliente();
    await sembrar(clientId);
    const s = (await leerSnapshotMetaAds({ clientId, baseDeDatos }))!.snapshot;
    expect(s.campanas).toEqual([]);
    expect(s.alcancePorCampana).toEqual([]);
    expect(s.filas[0]).toMatchObject({
      clics: 0,
      visitasPaginaDestino: 0,
      visitasPerfilInstagram: 0,
      resultados: 0,
      tipoResultado: "",
    });
  });

  it("mapea las columnas nuevas de daily, las campañas y el alcance por campaña", async () => {
    const clientId = await nuevoCliente();
    await sembrar(clientId);
    await baseDeDatos
      .update(schema.metaAdsDaily)
      .set({
        clicks: 9,
        landingPageViews: 4,
        igProfileVisits: 2,
        results: 7.5,
        resultIndicator: "profile_visit_view",
      })
      .where(eq(schema.metaAdsDaily.clientId, clientId));
    await baseDeDatos.insert(schema.metaAdsCampaigns).values([
      {
        clientId,
        campaignId: "222",
        name: "Dos",
        status: "en_pausa",
        budgetType: "total",
        budgetAmount: 1000,
        currency: "USD",
        syncedAt: SYNC,
      },
      {
        clientId,
        campaignId: "111",
        name: "Una",
        status: "activa",
        budgetType: "diario",
        budgetAmount: 25.5,
        currency: "USD",
        syncedAt: SYNC,
      },
      {
        clientId,
        campaignId: "333",
        name: "Tres",
        status: "otro",
        budgetType: "conjuntos",
        budgetAmount: null,
        currency: "USD",
        syncedAt: SYNC,
      },
    ]);
    await baseDeDatos.insert(schema.metaAdsAlcanceCampana).values({
      clientId,
      campaignId: "111",
      tipo: "28d:actual",
      desde: "2026-10-29",
      hasta: "2026-11-25",
      reach: 700,
      syncedAt: SYNC,
    });

    const s = (await leerSnapshotMetaAds({ clientId, baseDeDatos }))!.snapshot;
    expect(s.filas[0]).toMatchObject({
      clics: 9,
      visitasPaginaDestino: 4,
      visitasPerfilInstagram: 2,
      resultados: 7.5,
      tipoResultado: "profile_visit_view",
    });
    expect(s.campanas).toEqual([
      {
        campanaId: "111",
        nombre: "Una",
        estado: "activa",
        presupuesto: { tipo: "diario", importe: 25.5 },
      },
      {
        campanaId: "222",
        nombre: "Dos",
        estado: "en_pausa",
        presupuesto: { tipo: "total", importe: 1000 },
      },
      { campanaId: "333", nombre: "Tres", estado: "otro", presupuesto: { tipo: "conjuntos" } },
    ]);
    expect(s.alcancePorCampana).toEqual([
      { campanaId: "111", desde: "2026-10-29", hasta: "2026-11-25", alcance: 700 },
    ]);
  });
});
