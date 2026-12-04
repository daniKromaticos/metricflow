import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";

vi.mock("@/lib/dal", () => ({ requireAgencia: vi.fn() }));
vi.mock("@/db", () => ({ db: () => ({}) }));

import { conectarCuenta, leerConexionMetaAdsPorSlug } from "./meta-ads-conexion";
import { ErrorMetaAds } from "./meta-ads-errores";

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

let contador = 0;
async function nuevoCliente(opciones: { cuenta?: string; archivado?: boolean } = {}) {
  const slug = `meta-conexion-${++contador}`;
  const [cliente] = await baseDeDatos
    .insert(schema.clients)
    .values({
      name: `Cliente ${contador}`,
      slug,
      archivedAt: opciones.archivado ? new Date() : null,
    })
    .returning();
  if (opciones.cuenta) {
    await baseDeDatos.insert(schema.dataSources).values({
      clientId: cliente!.id,
      kind: "meta_ads",
      config: { kind: "meta_ads", adAccountId: opciones.cuenta },
    });
  }
  return { id: cliente!.id, slug };
}

async function insertarDatos(clientId: string, fechas: string[]) {
  await baseDeDatos.insert(schema.metaAdsDaily).values(
    fechas.map((date) => ({
      clientId,
      date,
      campaignId: "111",
      campaignName: "C",
      objective: "",
      spend: 1,
      impressions: 1,
      reach: 1,
      linkClicks: 1,
      purchases: 0,
      purchaseValue: 0,
      leads: 0,
      currency: "EUR",
    })),
  );
  await baseDeDatos.insert(schema.metaAdsAlcance).values({
    clientId,
    tipo: "historico",
    desde: fechas[0]!,
    hasta: fechas.at(-1)!,
    reach: 1,
    timeZone: "Europe/Madrid",
    currency: "EUR",
    syncedAt: new Date(),
  });
}

const fuenteDe = async (clientId: string) =>
  (
    await baseDeDatos
      .select()
      .from(schema.dataSources)
      .where(eq(schema.dataSources.clientId, clientId))
  )[0];
const diasDe = async (clientId: string) =>
  (
    await baseDeDatos
      .select()
      .from(schema.metaAdsDaily)
      .where(eq(schema.metaAdsDaily.clientId, clientId))
  ).length;
const alcancesDe = async (clientId: string) =>
  (
    await baseDeDatos
      .select()
      .from(schema.metaAdsAlcance)
      .where(eq(schema.metaAdsAlcance.clientId, clientId))
  ).length;

describe("conectarCuenta", () => {
  it("crea la fuente habilitada si no existía", async () => {
    const c = await nuevoCliente();
    expect(await conectarCuenta({ clientId: c.id, cuentaId: "222", baseDeDatos })).toEqual({
      cambio: "nueva",
    });
    expect(await fuenteDe(c.id)).toMatchObject({
      kind: "meta_ads",
      enabled: true,
      config: { kind: "meta_ads", adAccountId: "222" },
    });
  });

  it("misma cuenta habilitada: sin cambios", async () => {
    const c = await nuevoCliente({ cuenta: "111" });
    expect(await conectarCuenta({ clientId: c.id, cuentaId: "111", baseDeDatos })).toEqual({
      cambio: "sin_cambios",
    });
  });

  it("misma cuenta deshabilitada: reactiva y conserva datos", async () => {
    const c = await nuevoCliente({ cuenta: "111" });
    await insertarDatos(c.id, ["2026-11-01"]);
    await baseDeDatos
      .update(schema.dataSources)
      .set({ enabled: false })
      .where(eq(schema.dataSources.clientId, c.id));
    expect(await conectarCuenta({ clientId: c.id, cuentaId: "111", baseDeDatos })).toEqual({
      cambio: "reactivada",
    });
    expect((await fuenteDe(c.id))?.enabled).toBe(true);
    expect(await diasDe(c.id)).toBe(1);
  });

  it("cuenta distinta: resetea la sync y borra daily y alcance solo de ese cliente", async () => {
    const a = await nuevoCliente({ cuenta: "111" });
    const b = await nuevoCliente({ cuenta: "111" });
    await insertarDatos(a.id, ["2026-11-01", "2026-11-02"]);
    await insertarDatos(b.id, ["2026-11-01"]);
    await baseDeDatos
      .update(schema.dataSources)
      .set({ lastSyncedAt: new Date(), lastSyncError: "fallo previo" })
      .where(eq(schema.dataSources.clientId, a.id));

    expect(await conectarCuenta({ clientId: a.id, cuentaId: "999", baseDeDatos })).toEqual({
      cambio: "cambiada",
    });
    expect(await fuenteDe(a.id)).toMatchObject({
      config: { kind: "meta_ads", adAccountId: "999" },
      lastSyncedAt: null,
      lastSyncError: null,
      enabled: true,
    });
    expect(await diasDe(a.id)).toBe(0);
    expect(await alcancesDe(a.id)).toBe(0);
    expect(await diasDe(b.id)).toBe(1);
    expect(await alcancesDe(b.id)).toBe(1);
  });

  it("cliente inexistente o archivado: ErrorMetaAds", async () => {
    await expect(
      conectarCuenta({
        clientId: "00000000-0000-4000-8000-000000000000",
        cuentaId: "1",
        baseDeDatos,
      }),
    ).rejects.toBeInstanceOf(ErrorMetaAds);
    const c = await nuevoCliente({ archivado: true });
    await expect(
      conectarCuenta({ clientId: c.id, cuentaId: "1", baseDeDatos }),
    ).rejects.toThrowError(/archivado/);
  });
});

describe("leerConexionMetaAdsPorSlug", () => {
  it("slug inexistente o archivado: null", async () => {
    expect(await leerConexionMetaAdsPorSlug(baseDeDatos, "no-existe")).toBeNull();
    const c = await nuevoCliente({ archivado: true });
    expect(await leerConexionMetaAdsPorSlug(baseDeDatos, c.slug)).toBeNull();
  });

  it("sin fuente: conexion null", async () => {
    const c = await nuevoCliente();
    const r = await leerConexionMetaAdsPorSlug(baseDeDatos, c.slug);
    expect(r?.conexion).toBeNull();
    expect(r?.cliente.id).toBe(c.id);
  });

  it("con fuente: cuenta, estado y resumen de días", async () => {
    const c = await nuevoCliente({ cuenta: "123" });
    await insertarDatos(c.id, ["2026-11-01", "2026-11-03"]);
    const r = await leerConexionMetaAdsPorSlug(baseDeDatos, c.slug);
    expect(r?.conexion).toEqual({
      cuentaId: "123",
      habilitada: true,
      ultimaSincronizacion: null,
      ultimoError: null,
      diasGuardados: 2,
      primerDia: "2026-11-01",
      ultimoDia: "2026-11-03",
      credencial: "agencia",
    });
  });
});
