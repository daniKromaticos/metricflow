import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";

vi.mock("@/lib/dal", () => ({ requireAgencia: vi.fn() }));
vi.mock("@/db", () => ({ db: () => ({}) }));

import { conectarPropiedad, leerConexionGa4PorSlug } from "./ga4-conexion";
import { ErrorGa4 } from "./ga4-errores";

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
async function nuevoCliente(opciones: { propiedad?: string; archivado?: boolean } = {}) {
  const slug = `conexion-${++contador}`;
  const [cliente] = await baseDeDatos
    .insert(schema.clients)
    .values({
      name: `Cliente ${contador}`,
      slug,
      archivedAt: opciones.archivado ? new Date() : null,
    })
    .returning();
  if (opciones.propiedad) {
    await baseDeDatos.insert(schema.dataSources).values({
      clientId: cliente!.id,
      kind: "ga4",
      config: { kind: "ga4", propertyId: opciones.propiedad },
    });
  }
  return { id: cliente!.id, slug };
}

async function insertarDias(clientId: string, fechas: string[]) {
  await baseDeDatos.insert(schema.ga4Daily).values(
    fechas.map((date) => ({
      clientId,
      date,
      channel: "Direct",
      campaign: "(not set)",
      sessions: 1,
      activeUsers: 1,
      newUsers: 1,
      engagedSessions: 1,
      keyEvents: 0,
      transactions: 0,
      revenue: 0,
      engagementSeconds: 1,
      currency: "EUR",
      syncedAt: new Date(),
    })),
  );
}

const fuenteDe = async (clientId: string) =>
  (
    await baseDeDatos
      .select()
      .from(schema.dataSources)
      .where(eq(schema.dataSources.clientId, clientId))
  )[0];
const diasDe = async (clientId: string) =>
  (await baseDeDatos.select().from(schema.ga4Daily).where(eq(schema.ga4Daily.clientId, clientId)))
    .length;

describe("conectarPropiedad", () => {
  it("crea la fuente habilitada si no existía", async () => {
    const c = await nuevoCliente();
    const r = await conectarPropiedad({ clientId: c.id, propiedadId: "222", baseDeDatos });
    expect(r).toEqual({ cambio: "nueva" });
    expect(await fuenteDe(c.id)).toMatchObject({
      enabled: true,
      config: { kind: "ga4", propertyId: "222" },
    });
  });

  it("misma propiedad ya habilitada: sin cambios", async () => {
    const c = await nuevoCliente({ propiedad: "111" });
    const r = await conectarPropiedad({ clientId: c.id, propiedadId: "111", baseDeDatos });
    expect(r).toEqual({ cambio: "sin_cambios" });
  });

  it("misma propiedad deshabilitada: reactiva y conserva datos", async () => {
    const c = await nuevoCliente({ propiedad: "111" });
    await insertarDias(c.id, ["2026-11-01"]);
    await baseDeDatos
      .update(schema.dataSources)
      .set({ enabled: false })
      .where(eq(schema.dataSources.clientId, c.id));
    const r = await conectarPropiedad({ clientId: c.id, propiedadId: "111", baseDeDatos });
    expect(r).toEqual({ cambio: "reactivada" });
    expect((await fuenteDe(c.id))?.enabled).toBe(true);
    expect(await diasDe(c.id)).toBe(1);
  });

  it("propiedad distinta: resetea la sync y borra ga4_daily solo de ese cliente", async () => {
    const a = await nuevoCliente({ propiedad: "111" });
    const b = await nuevoCliente({ propiedad: "111" });
    await insertarDias(a.id, ["2026-11-01", "2026-11-02"]);
    await insertarDias(b.id, ["2026-11-01"]);
    await baseDeDatos
      .update(schema.dataSources)
      .set({ lastSyncedAt: new Date(), lastSyncError: "fallo previo" })
      .where(eq(schema.dataSources.clientId, a.id));

    const r = await conectarPropiedad({ clientId: a.id, propiedadId: "999", baseDeDatos });
    expect(r).toEqual({ cambio: "cambiada" });
    expect(await fuenteDe(a.id)).toMatchObject({
      config: { kind: "ga4", propertyId: "999" },
      lastSyncedAt: null,
      lastSyncError: null,
      enabled: true,
    });
    expect(await diasDe(a.id)).toBe(0);
    expect(await diasDe(b.id)).toBe(1);
  });

  it("propiedad distinta: borra también totales y páginas; misma propiedad los conserva", async () => {
    const c = await nuevoCliente({ propiedad: "111" });
    await baseDeDatos.insert(schema.ga4Totales).values({
      clientId: c.id,
      tipo: "historico",
      desde: "2025-12-01",
      hasta: "2026-11-26",
      activeUsers: 10,
      organicActiveUsers: 5,
      timeZone: "Europe/Madrid",
      currency: "EUR",
    });
    await baseDeDatos.insert(schema.ga4Paginas).values({
      clientId: c.id,
      path: "/",
      title: "Inicio",
      desde: "2026-10-29",
      hasta: "2026-11-25",
      views: 1,
      activeUsers: 1,
      engagementSeconds: 1,
    });
    const cuenta = async () => [
      (
        await baseDeDatos
          .select()
          .from(schema.ga4Totales)
          .where(eq(schema.ga4Totales.clientId, c.id))
      ).length,
      (
        await baseDeDatos
          .select()
          .from(schema.ga4Paginas)
          .where(eq(schema.ga4Paginas.clientId, c.id))
      ).length,
    ];
    await conectarPropiedad({ clientId: c.id, propiedadId: "111", baseDeDatos });
    expect(await cuenta()).toEqual([1, 1]);
    await conectarPropiedad({ clientId: c.id, propiedadId: "222", baseDeDatos });
    expect(await cuenta()).toEqual([0, 0]);
  });

  it("cliente archivado: ErrorGa4 en español y no crea fuente", async () => {
    const c = await nuevoCliente({ archivado: true });
    const p = conectarPropiedad({ clientId: c.id, propiedadId: "222", baseDeDatos });
    await expect(p).rejects.toBeInstanceOf(ErrorGa4);
    await expect(p).rejects.toThrow("archivado");
    expect(await fuenteDe(c.id)).toBeUndefined();
  });

  it("cliente inexistente: ErrorGa4", async () => {
    await expect(
      conectarPropiedad({
        clientId: "6f1f1b1e-0f0a-4a0e-9a64-3a2b1c0d9e8f",
        propiedadId: "222",
        baseDeDatos,
      }),
    ).rejects.toThrow("no existe");
  });
});

describe("leerConexionGa4PorSlug", () => {
  it("devuelve días guardados y primer/último día", async () => {
    const c = await nuevoCliente({ propiedad: "111" });
    await insertarDias(c.id, ["2026-11-03", "2026-11-01", "2026-11-02"]);
    const r = await leerConexionGa4PorSlug(baseDeDatos, c.slug);
    expect(r?.cliente).toMatchObject({ id: c.id, slug: c.slug });
    expect(r?.conexion).toMatchObject({
      propiedadId: "111",
      habilitada: true,
      ultimaSincronizacion: null,
      ultimoError: null,
      diasGuardados: 3,
      primerDia: "2026-11-01",
      ultimoDia: "2026-11-03",
    });
  });

  it("sin datos: ceros y nulos", async () => {
    const c = await nuevoCliente({ propiedad: "111" });
    const r = await leerConexionGa4PorSlug(baseDeDatos, c.slug);
    expect(r?.conexion).toMatchObject({ diasGuardados: 0, primerDia: null, ultimoDia: null });
  });

  it("sin fuente ga4: conexion null", async () => {
    const c = await nuevoCliente();
    expect((await leerConexionGa4PorSlug(baseDeDatos, c.slug))?.conexion).toBeNull();
  });

  it("slug inexistente o cliente archivado: null", async () => {
    const c = await nuevoCliente({ archivado: true });
    expect(await leerConexionGa4PorSlug(baseDeDatos, c.slug)).toBeNull();
    expect(await leerConexionGa4PorSlug(baseDeDatos, "no-existe")).toBeNull();
  });
});
