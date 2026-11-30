import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";

const pg = new PGlite();
const baseDeDatos = drizzle(pg, { schema });

const requireUser = vi.hoisted(() => vi.fn());
vi.mock("@/db", () => ({ db: () => baseDeDatos }));
vi.mock("@/lib/dal", () => ({ requireUser }));

import { marcarTourVisto } from "./acciones";
import { tourPendiente } from "./tour";

const ID_CLIENTE = "00000000-0000-4000-8000-0000000000c1";
const ID_EQUIPO = "00000000-0000-4000-8000-0000000000e1";
const ID_EMPRESA = "00000000-0000-4000-8000-0000000000a1";

beforeAll(async () => {
  await pg.exec(`
    CREATE ROLE anon NOLOGIN;
    CREATE ROLE authenticated NOLOGIN;
    CREATE SCHEMA vault;
    CREATE TABLE vault.secrets (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), secret text NOT NULL);
    CREATE SCHEMA auth;
    CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, email_confirmed_at timestamptz, raw_app_meta_data jsonb, last_sign_in_at timestamptz, banned_until timestamptz);
  `);
  await migrate(baseDeDatos, { migrationsFolder: join(__dirname, "../../db/migrations") });
  await baseDeDatos.insert(schema.clients).values({ id: ID_EMPRESA, name: "Beco", slug: "beco" });
});
afterAll(async () => {
  await pg.close();
});

beforeEach(async () => {
  await baseDeDatos.delete(schema.usuarios);
  await baseDeDatos.insert(schema.usuarios).values([
    {
      id: ID_CLIENTE,
      email: "cliente@beco.com",
      rol: "cliente",
      clientId: ID_EMPRESA,
      secciones: ["resumen"],
    },
    { id: ID_EQUIPO, email: "equipo@agencia.com", rol: "equipo" },
  ]);
  requireUser.mockReset();
});

const vistoEn = async (id: string) =>
  (
    await baseDeDatos
      .select({ t: schema.usuarios.tourVistoEn })
      .from(schema.usuarios)
      .where(eq(schema.usuarios.id, id))
  )[0]?.t;

describe("tourPendiente", () => {
  it("un cliente que no lo ha visto: true", async () => {
    requireUser.mockResolvedValue({ id: ID_CLIENTE, rol: "cliente" });
    expect(await tourPendiente()).toBe(true);
  });

  it("la agencia: false", async () => {
    requireUser.mockResolvedValue({ id: ID_EQUIPO, rol: "equipo" });
    expect(await tourPendiente()).toBe(false);
  });

  it("un cliente que ya lo vio: false", async () => {
    await baseDeDatos
      .update(schema.usuarios)
      .set({ tourVistoEn: new Date() })
      .where(eq(schema.usuarios.id, ID_CLIENTE));
    requireUser.mockResolvedValue({ id: ID_CLIENTE, rol: "cliente" });
    expect(await tourPendiente()).toBe(false);
  });
});

describe("marcarTourVisto", () => {
  it("marca la fila del propio usuario y deja de estar pendiente", async () => {
    requireUser.mockResolvedValue({ id: ID_CLIENTE, rol: "cliente" });
    expect(await marcarTourVisto()).toEqual({ ok: true });
    expect(await vistoEn(ID_CLIENTE)).toBeInstanceOf(Date);
    expect(await tourPendiente()).toBe(false);
    expect(await vistoEn(ID_EQUIPO)).toBeNull();
  });

  it("es idempotente: no pisa la primera fecha", async () => {
    requireUser.mockResolvedValue({ id: ID_CLIENTE, rol: "cliente" });
    await marcarTourVisto();
    const primera = await vistoEn(ID_CLIENTE);
    await new Promise((r) => setTimeout(r, 20));
    await marcarTourVisto();
    expect((await vistoEn(ID_CLIENTE))?.getTime()).toBe(primera?.getTime());
  });

  it("un usuario sin fila (admin de arranque) no rompe nada", async () => {
    requireUser.mockResolvedValue({ id: "00000000-0000-4000-8000-0000000000ff", rol: "admin" });
    expect(await marcarTourVisto()).toEqual({ ok: true });
  });
});
