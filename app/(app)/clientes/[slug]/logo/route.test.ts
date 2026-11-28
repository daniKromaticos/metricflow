import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { guardarLogo } from "@/lib/clientes/logo";
import { PNG } from "@/test/logos";

const m = vi.hoisted(() => ({
  requireUser: vi.fn(),
  tieneAccesoCliente: vi.fn(),
  base: null as unknown,
}));

vi.mock("@/lib/dal", () => ({
  requireUser: m.requireUser,
  requireAgencia: vi.fn(),
  tieneAccesoCliente: m.tieneAccesoCliente,
}));
vi.mock("@/db", () => ({ db: () => m.base }));

import { GET } from "./route";

const pg = new PGlite();
const baseDeDatos = drizzle(pg, { schema });
m.base = baseDeDatos;

let conLogo: { id: string; slug: string; version: string };
let sinLogo: { id: string; slug: string };
let archivado: { id: string; slug: string };

beforeAll(async () => {
  await pg.exec(`
    CREATE ROLE anon NOLOGIN;
    CREATE ROLE authenticated NOLOGIN;
    CREATE SCHEMA vault;
    CREATE TABLE vault.secrets (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), secret text NOT NULL);
  `);
  await migrate(baseDeDatos, { migrationsFolder: join(__dirname, "../../../../../db/migrations") });
  const crear = async (slug: string, archivar = false) => {
    const [c] = await baseDeDatos
      .insert(schema.clients)
      .values({ name: slug, slug, archivedAt: archivar ? new Date() : null })
      .returning();
    return { id: c!.id, slug };
  };
  const a = await crear("con-logo");
  await guardarLogo({ clientId: a.id, bytes: PNG, mime: "image/png", baseDeDatos });
  const [fila] = await baseDeDatos.select().from(schema.clientLogos);
  conLogo = { ...a, version: fila!.updatedAt.toISOString() };
  sinLogo = await crear("sin-logo");
  archivado = await crear("archivado", true);
  await guardarLogo({ clientId: archivado.id, bytes: PNG, mime: "image/png", baseDeDatos });
});
afterAll(async () => {
  await pg.close();
});

beforeEach(() => {
  vi.resetAllMocks();
  m.tieneAccesoCliente.mockResolvedValue(true);
});

const pedir = (slug: string, consulta = "", cabeceras: Record<string, string> = {}) =>
  GET(new Request(`https://app.test/clientes/${slug}/logo${consulta}`, { headers: cabeceras }), {
    params: Promise.resolve({ slug }),
  } as never);

describe("GET /clientes/[slug]/logo", () => {
  it("con acceso: 200, bytes y cabeceras de seguridad y de caché", async () => {
    const r = await pedir(conLogo.slug, `?v=${encodeURIComponent(conLogo.version)}`);
    expect(r.status).toBe(200);
    expect(Array.from(new Uint8Array(await r.arrayBuffer()))).toEqual(Array.from(PNG));
    expect(r.headers.get("content-type")).toBe("image/png");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(r.headers.get("content-security-policy")).toBe("default-src 'none'; sandbox");
    expect(r.headers.get("content-disposition")).toBe("inline");
    expect(r.headers.get("cache-control")).toBe("private, max-age=3600");
    expect(r.headers.get("cache-control")).not.toContain("immutable");
    expect(r.headers.get("etag")).toBe(`"${conLogo.version}"`);
    expect(r.headers.get("vary")).toBe("Cookie");
    expect(m.tieneAccesoCliente).toHaveBeenCalledWith(conLogo.id);
  });

  it("If-None-Match igual al ETag: 304 sin cuerpo (tras comprobar el acceso)", async () => {
    const r = await pedir(conLogo.slug, "", { "If-None-Match": `"${conLogo.version}"` });
    expect(r.status).toBe(304);
    expect(await r.text()).toBe("");
    expect(r.headers.get("etag")).toBe(`"${conLogo.version}"`);
    expect(r.headers.get("vary")).toBe("Cookie");
    expect(m.requireUser).toHaveBeenCalled();
    expect(m.tieneAccesoCliente).toHaveBeenCalledWith(conLogo.id);
  });

  it("If-None-Match distinto: 200 con el cuerpo", async () => {
    const r = await pedir(conLogo.slug, "", { "If-None-Match": '"otra"' });
    expect(r.status).toBe(200);
  });

  it("sin acceso: 404 aunque mande un If-None-Match válido", async () => {
    m.tieneAccesoCliente.mockResolvedValueOnce(false);
    const r = await pedir(conLogo.slug, "", { "If-None-Match": `"${conLogo.version}"` });
    expect(r.status).toBe(404);
    expect(r.headers.get("etag")).toBeNull();
  });

  it("sin acceso, slug inexistente, sin logo y archivado: 404 idéntico", async () => {
    m.tieneAccesoCliente.mockResolvedValueOnce(false);
    const sinAcceso = await pedir(conLogo.slug);
    const inexistente = await pedir("no-existe");
    const sin = await pedir(sinLogo.slug);
    const arch = await pedir(archivado.slug);
    const respuestas = [sinAcceso, inexistente, sin, arch];
    for (const r of respuestas) expect(r.status).toBe(404);
    const cuerpos = await Promise.all(respuestas.map((r) => r.text()));
    expect(new Set(cuerpos).size).toBe(1);
    const cabeceras = respuestas.map((r) => JSON.stringify([...r.headers.entries()].sort()));
    expect(new Set(cabeceras).size).toBe(1);
  });

  it("sin sesión: la redirección de requireUser se propaga y no se lee nada", async () => {
    m.requireUser.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(pedir(conLogo.slug)).rejects.toThrow("NEXT_REDIRECT");
    expect(m.tieneAccesoCliente).not.toHaveBeenCalled();
  });
});
