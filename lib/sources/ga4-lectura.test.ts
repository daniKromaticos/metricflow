import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { calcularPeriodo } from "@/lib/rules/periodos";
import * as schema from "@/db/schema";
import { leerSnapshotGa4 } from "./ga4-lectura";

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
async function nuevoCliente(opciones: { ga4?: boolean; habilitada?: boolean } = {}) {
  const { ga4 = true, habilitada = true } = opciones;
  const slug = `lectura-${++contador}`;
  const [cliente] = await baseDeDatos
    .insert(schema.clients)
    .values({ name: slug, slug })
    .returning();
  if (ga4) {
    await baseDeDatos.insert(schema.dataSources).values({
      clientId: cliente!.id,
      kind: "ga4",
      config: { kind: "ga4", propertyId: "111111111" },
      enabled: habilitada,
      lastSyncedAt: new Date("2026-11-26T10:00:00Z"),
    });
  }
  return cliente!.id;
}

const total = (
  clientId: string,
  tipo: string,
  desde: string,
  hasta: string,
  activeUsers: number,
  organicActiveUsers: number,
) => ({
  clientId,
  tipo,
  desde,
  hasta,
  activeUsers,
  organicActiveUsers,
  timeZone: "Europe/Madrid",
  currency: "EUR",
  syncedAt: new Date("2026-11-26T10:00:00Z"),
});

const diaria = (clientId: string, date: string) => ({
  clientId,
  date,
  channel: "Direct",
  campaign: "(not set)",
  sessions: 10,
  activeUsers: 5,
  newUsers: 3,
  engagedSessions: 4,
  keyEvents: 1.5,
  transactions: 1,
  revenue: 12.34,
  itemViews: 50,
  addToCarts: 20,
  addToWishlists: 4,
  beginCheckouts: 9,
  engagementSeconds: 30,
  currency: "EUR",
  syncedAt: new Date(),
});

describe("leerSnapshotGa4", () => {
  it("null sin fuente ga4, con fuente deshabilitada o sin fila histórico", async () => {
    const sinFuente = await nuevoCliente({ ga4: false });
    const deshabilitada = await nuevoCliente({ habilitada: false });
    await baseDeDatos
      .insert(schema.ga4Totales)
      .values(total(deshabilitada, "historico", "2026-11-01", "2026-11-26", 1, 1));
    const sinHistorico = await nuevoCliente();
    await baseDeDatos
      .insert(schema.ga4Totales)
      .values(total(sinHistorico, "28d:actual", "2026-10-29", "2026-11-25", 1, 1));

    for (const clientId of [sinFuente, deshabilitada, sinHistorico]) {
      expect(await leerSnapshotGa4({ clientId, baseDeDatos })).toBeNull();
    }
  });

  it("construye un snapshot válido con filas del rango, páginas y usuarios por rango", async () => {
    const clientId = await nuevoCliente();
    await baseDeDatos
      .insert(schema.ga4Totales)
      .values([
        total(clientId, "historico", "2026-11-01", "2026-11-26", 1000, 400),
        total(clientId, "28d:actual", "2026-10-29", "2026-11-25", 100, 40),
        total(clientId, "28d:anterior", "2026-10-01", "2026-10-28", 90, 30),
      ]);
    // La fila del 31 de octubre queda fuera del rango del histórico y no debe aparecer.
    await baseDeDatos
      .insert(schema.ga4Daily)
      .values([
        diaria(clientId, "2026-10-31"),
        diaria(clientId, "2026-11-02"),
        diaria(clientId, "2026-11-26"),
      ]);
    await baseDeDatos.insert(schema.ga4Paginas).values([
      {
        clientId,
        path: "/b",
        title: "B",
        desde: "2026-10-29",
        hasta: "2026-11-25",
        views: 5,
        activeUsers: 3,
        engagementSeconds: 1,
      },
      {
        clientId,
        path: "/a",
        title: "A",
        desde: "2026-10-29",
        hasta: "2026-11-25",
        views: 50,
        activeUsers: 30,
        engagementSeconds: 10.5,
      },
    ]);

    const r = await leerSnapshotGa4({ clientId, baseDeDatos });

    expect(r!.ultimaSincronizacion?.toISOString()).toBe("2026-11-26T10:00:00.000Z");
    const s = r!.snapshot;
    expect(s).toMatchObject({
      propiedadId: "111111111",
      moneda: "EUR",
      zonaHoraria: "Europe/Madrid",
      desde: "2026-11-01",
      hasta: "2026-11-26",
      usuariosActivosTotales: 1000,
      rangoPaginas: { desde: "2026-10-29", hasta: "2026-11-25" },
      obtenidoEn: "2026-11-26T10:00:00.000Z",
    });
    expect(s.filas.map((f) => f.fecha)).toEqual(["2026-11-02", "2026-11-26"]);
    expect(s.filas[0]).toMatchObject({ eventosClave: 1.5, ingresos: 12.34 });
    expect(s.filas[0]).toMatchObject({
      vistasProducto: 50,
      agregadosCarrito: 20,
      agregadosFavoritos: 4,
      iniciosCheckout: 9,
    });
    expect(s.paginas.map((p) => p.ruta)).toEqual(["/a", "/b"]);
    expect(s.usuariosPorRango).toEqual([
      { desde: "2026-10-29", hasta: "2026-11-25", usuariosActivos: 100, usuariosOrganicos: 40 },
      { desde: "2026-10-01", hasta: "2026-10-28", usuariosActivos: 90, usuariosOrganicos: 30 },
      { desde: "2026-11-01", hasta: "2026-11-26", usuariosActivos: 1000, usuariosOrganicos: 400 },
    ]);
  });

  it("sin filas ni páginas: moneda de historico y rangoPaginas del periodo actual", async () => {
    const clientId = await nuevoCliente();
    await baseDeDatos
      .insert(schema.ga4Totales)
      .values([
        { ...total(clientId, "historico", "2026-11-01", "2026-11-26", 0, 0), currency: "MXN" },
        total(clientId, "28d:actual", "2026-10-29", "2026-11-25", 0, 0),
      ]);
    const r = await leerSnapshotGa4({ clientId, baseDeDatos });
    expect(r!.snapshot.moneda).toBe("MXN");
    expect(r!.snapshot.filas).toEqual([]);
    expect(r!.snapshot.paginas).toEqual([]);
    expect(r!.snapshot.rangoPaginas).toEqual({ desde: "2026-10-29", hasta: "2026-11-25" });
  });

  it("calcularPeriodo(obtenidoEn) reproduce los rangos actual y anterior guardados", async () => {
    const clientId = await nuevoCliente();
    const p = calcularPeriodo(new Date("2026-11-26T10:00:00Z"));
    await baseDeDatos
      .insert(schema.ga4Totales)
      .values([
        total(clientId, "historico", "2025-12-01", "2026-11-26", 9, 3),
        total(clientId, "28d:actual", p.desde, p.hasta, 5, 2),
        total(clientId, "28d:anterior", p.anteriorDesde, p.anteriorHasta, 4, 1),
      ]);
    const { snapshot } = (await leerSnapshotGa4({ clientId, baseDeDatos }))!;
    const q = calcularPeriodo(new Date(snapshot.obtenidoEn));
    const rangos = snapshot.usuariosPorRango!;
    expect(rangos[0]).toMatchObject({ desde: q.desde, hasta: q.hasta });
    expect(rangos[1]).toMatchObject({ desde: q.anteriorDesde, hasta: q.anteriorHasta });
  });

  it("usuariosPorRango: todos los presets sin rangos repetidos y rangoPaginas del 28d:actual", async () => {
    const clientId = await nuevoCliente();
    await baseDeDatos.insert(schema.ga4Totales).values([
      total(clientId, "historico", "2025-12-01", "2026-11-26", 1000, 400),
      total(clientId, "7d:actual", "2026-11-19", "2026-11-25", 10, 4),
      total(clientId, "7d:anterior", "2026-11-12", "2026-11-18", 9, 3),
      total(clientId, "28d:actual", "2026-10-29", "2026-11-25", 100, 40),
      total(clientId, "28d:anterior", "2026-10-01", "2026-10-28", 90, 30),
      // Comparte rango con 28d:actual: no debe repetirse.
      total(clientId, "90d:actual", "2026-10-29", "2026-11-25", 100, 40),
      total(clientId, "90d:anterior", "2026-07-01", "2026-10-28", 300, 100),
    ]);
    const { snapshot } = (await leerSnapshotGa4({ clientId, baseDeDatos }))!;
    const rangos = snapshot.usuariosPorRango!.map((r) => `${r.desde}|${r.hasta}`);
    expect(rangos).toHaveLength(6);
    expect(new Set(rangos).size).toBe(6);
    expect(rangos).toContain("2026-11-19|2026-11-25");
    expect(rangos).toContain("2025-12-01|2026-11-26");
    expect(snapshot.rangoPaginas).toEqual({ desde: "2026-10-29", hasta: "2026-11-25" });
  });

  it("solo devuelve filas dentro de [historico.desde, historico.hasta]", async () => {
    const clientId = await nuevoCliente();
    await baseDeDatos
      .insert(schema.ga4Totales)
      .values(total(clientId, "historico", "2026-11-05", "2026-11-26", 1, 1));
    await baseDeDatos
      .insert(schema.ga4Daily)
      .values([diaria(clientId, "2026-11-04"), diaria(clientId, "2026-11-05")]);
    const r = await leerSnapshotGa4({ clientId, baseDeDatos });
    expect(r!.snapshot.filas.map((f) => f.fecha)).toEqual(["2026-11-05"]);
  });

  it("datos guardados inválidos: registra en español y devuelve null", async () => {
    const clientId = await nuevoCliente();
    // Una zona horaria vacía incumple el contrato (min 1) pero no el CHECK de la tabla.
    await baseDeDatos
      .insert(schema.ga4Totales)
      .values({ ...total(clientId, "historico", "2026-11-01", "2026-11-26", 1, 1), timeZone: "" });
    const consola = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await leerSnapshotGa4({ clientId, baseDeDatos })).toBeNull();
    expect(consola).toHaveBeenCalledWith(
      expect.stringContaining("no cumplen el contrato"),
      expect.anything(),
    );
    consola.mockRestore();
  });
});
