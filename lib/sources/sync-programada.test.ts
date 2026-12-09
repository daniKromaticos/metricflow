import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import {
  estaPendiente,
  type FuenteProgramada,
  type Sincronizador,
  listarFuentesProgramadas,
  sincronizarFuentesProgramadas,
} from "./sync-programada";

const pg = new PGlite();
const baseDeDatos = drizzle(pg, { schema });

// 2026-12-09 10:00 en Caracas (UTC-4).
const AHORA = new Date("2026-12-09T14:00:00Z");

let ga4Ok: string;
let metaConError: string;
let archivado: string;

async function cliente(slug: string, archivedAt: Date | null = null) {
  const [c] = await baseDeDatos
    .insert(schema.clients)
    .values({ name: slug, slug, archivedAt })
    .returning();
  return c!.id;
}

beforeAll(async () => {
  await pg.exec(`
    CREATE ROLE anon NOLOGIN;
    CREATE ROLE authenticated NOLOGIN;
    CREATE SCHEMA vault;
    CREATE TABLE vault.secrets (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), secret text NOT NULL);
  `);
  await migrate(baseDeDatos, { migrationsFolder: join(__dirname, "../../db/migrations") });

  ga4Ok = await cliente("ga4-ok");
  metaConError = await cliente("meta-error");
  archivado = await cliente("archivado", new Date());
  const desactivado = await cliente("desactivado");

  await baseDeDatos.insert(schema.dataSources).values([
    // Sincronizada hoy (hora de Caracas) sin error.
    {
      clientId: ga4Ok,
      kind: "ga4",
      config: { kind: "ga4", propertyId: "1" },
      lastSyncedAt: new Date("2026-12-09T13:00:00Z"),
    },
    {
      clientId: metaConError,
      kind: "meta_ads",
      config: { kind: "meta_ads", adAccountId: "2" },
      lastSyncError: "Token caducado.",
    },
    { clientId: archivado, kind: "ga4", config: { kind: "ga4", propertyId: "3" } },
    {
      clientId: desactivado,
      kind: "ga4",
      config: { kind: "ga4", propertyId: "4" },
      enabled: false,
    },
    { clientId: desactivado, kind: "demo", config: { kind: "demo", escenario: "x" } },
  ]);
});
afterAll(async () => {
  await pg.close();
});

const fuente = (parcial: Partial<FuenteProgramada>): FuenteProgramada => ({
  clientId: "c",
  kind: "ga4",
  lastSyncedAt: null,
  lastSyncError: null,
  ...parcial,
});

describe("estaPendiente", () => {
  it("nunca sincronizada o con error: pendiente", () => {
    expect(estaPendiente(fuente({}), AHORA)).toBe(true);
    expect(estaPendiente(fuente({ lastSyncedAt: AHORA, lastSyncError: "x" }), AHORA)).toBe(true);
  });

  it("compara el día en la zona de la agencia, no en UTC", () => {
    // 02:00 UTC del 9 = 22:00 del 8 en Caracas: es de ayer.
    expect(estaPendiente(fuente({ lastSyncedAt: new Date("2026-12-09T02:00:00Z") }), AHORA)).toBe(
      true,
    );
    // 05:00 UTC del 9 = 01:00 del 9 en Caracas: es de hoy.
    expect(estaPendiente(fuente({ lastSyncedAt: new Date("2026-12-09T05:00:00Z") }), AHORA)).toBe(
      false,
    );
  });
});

describe("listarFuentesProgramadas", () => {
  it("solo fuentes activas de GA4 y Meta de clientes no archivados", async () => {
    const fuentes = await listarFuentesProgramadas(baseDeDatos);
    expect(fuentes.map((f) => f.clientId).sort()).toEqual([ga4Ok, metaConError].sort());
  });
});

describe("sincronizarFuentesProgramadas", () => {
  it("sync diaria: todas; si una falla, las demás siguen", async () => {
    const sincronizar = vi.fn(async (f: FuenteProgramada) => {
      if (f.kind === "meta_ads") throw new Error("falla");
    });
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const resumen = await sincronizarFuentesProgramadas({
      baseDeDatos,
      soloPendientes: false,
      ahora: AHORA,
      sincronizar,
    });
    expect(sincronizar).toHaveBeenCalledTimes(2);
    expect(resumen).toEqual({
      total: 2,
      ok: 1,
      fallidas: [{ clientId: metaConError, kind: "meta_ads" }],
    });
    // El log no lleva el mensaje de errores ajenos (puede traer secretos).
    expect(JSON.stringify(error.mock.calls)).not.toContain("falla");
    error.mockRestore();
  });

  it("repaso: solo las pendientes", async () => {
    const sincronizar = vi.fn<Sincronizador>(async () => {});
    const resumen = await sincronizarFuentesProgramadas({
      baseDeDatos,
      soloPendientes: true,
      ahora: AHORA,
      sincronizar,
    });
    expect(sincronizar).toHaveBeenCalledTimes(1);
    expect(sincronizar.mock.calls[0]![0]).toMatchObject({
      clientId: metaConError,
      kind: "meta_ads",
    });
    expect(resumen).toEqual({ total: 1, ok: 1, fallidas: [] });
  });

  it("sin fuentes: no llama a nada", async () => {
    await baseDeDatos
      .update(schema.dataSources)
      .set({ enabled: false })
      .where(eq(schema.dataSources.enabled, true));
    const sincronizar = vi.fn<Sincronizador>(async () => {});
    const resumen = await sincronizarFuentesProgramadas({
      baseDeDatos,
      soloPendientes: false,
      ahora: AHORA,
      sincronizar,
    });
    expect(sincronizar).not.toHaveBeenCalled();
    expect(resumen).toEqual({ total: 0, ok: 0, fallidas: [] });
  });
});
