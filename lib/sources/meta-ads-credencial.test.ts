import { createHmac } from "node:crypto";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { ErrorMetaAds } from "./meta-ads-errores";

const entorno = vi.hoisted(() => ({
  token: "TOKEN_AGENCIA_1234567890abcdef" as string | undefined,
}));
vi.mock("@/lib/env", () => ({ env: () => ({ META_SYSTEM_USER_TOKEN: entorno.token }) }));
vi.mock("@/lib/dal", () => ({ requireAgencia: vi.fn() }));
vi.mock("@/db", () => ({ db: () => ({}) }));

import { crearFuenteMetaAds } from "./meta-ads";
import { conectarCuenta, leerConexionMetaAdsPorSlug } from "./meta-ads-conexion";
import { fuenteMetaAdsDeCliente } from "./meta-ads-credencial";

const pg = new PGlite();
const baseDeDatos = drizzle(pg, { schema });

const TOKEN_A = "EAAGclienteTokenUno1234567890";
const TOKEN_B = "EAAGclienteTokenDos1234567890";
const APP_SECRET = "0123456789abcdef0123456789abcdef";

beforeAll(async () => {
  await pg.exec(`
    CREATE ROLE anon NOLOGIN;
    CREATE ROLE authenticated NOLOGIN;
    CREATE SCHEMA vault;
    CREATE TABLE vault.secrets (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), secret text NOT NULL, description text
    );
    CREATE FUNCTION vault.create_secret(s text, n text, d text) RETURNS uuid
      LANGUAGE sql AS $$ INSERT INTO vault.secrets (secret, description) VALUES (s, d) RETURNING id $$;
    CREATE VIEW vault.decrypted_secrets AS SELECT id, secret AS decrypted_secret FROM vault.secrets;
  `);
  await migrate(baseDeDatos, { migrationsFolder: join(__dirname, "../../db/migrations") });
});
afterAll(async () => {
  await pg.close();
});

let contador = 0;
async function nuevoCliente(cuenta?: string) {
  const [c] = await baseDeDatos
    .insert(schema.clients)
    .values({ name: `Cred ${++contador}`, slug: `meta-cred-${contador}` })
    .returning();
  if (cuenta) {
    await baseDeDatos.insert(schema.dataSources).values({
      clientId: c!.id,
      kind: "meta_ads",
      config: { kind: "meta_ads", adAccountId: cuenta },
    });
  }
  return { id: c!.id, slug: c!.slug };
}

const fuenteDe = async (clientId: string) =>
  (
    await baseDeDatos
      .select()
      .from(schema.dataSources)
      .where(eq(schema.dataSources.clientId, clientId))
  )[0]!;
const secretos = async () =>
  (await pg.query<{ id: string; secret: string }>(`SELECT id, secret FROM vault.secrets`)).rows;
const existeSecreto = async (id: string) => (await secretos()).some((s) => s.id === id);

async function sembrarDatos(clientId: string) {
  await baseDeDatos.insert(schema.metaAdsDaily).values({
    clientId,
    date: "2026-11-01",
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
  });
  await baseDeDatos.insert(schema.metaAdsCampaigns).values({
    clientId,
    campaignId: "111",
    name: "C",
    status: "activa",
    budgetType: "diario",
    budgetAmount: 1,
    currency: "EUR",
    syncedAt: new Date(),
  } as never);
}
const filasDeTodas = async (clientId: string) => {
  const tablas = [
    schema.metaAdsDaily,
    schema.metaAdsAlcance,
    schema.metaAdsCampaigns,
    schema.metaAdsAlcanceCampana,
    schema.metaAdsAnunciosPeriodo,
    schema.metaAdsAnuncios,
    schema.metaAdsAnunciosDiario,
    schema.metaAdsAnunciosDiarioCobertura,
  ];
  let total = 0;
  for (const t of tablas) {
    total += (await baseDeDatos.select().from(t).where(eq(t.clientId, clientId))).length;
  }
  return total;
};

describe("conectarCuenta con credencial", () => {
  it("credencial de cliente: guarda el secreto y apunta secretId", async () => {
    const c = await nuevoCliente();
    await conectarCuenta({
      clientId: c.id,
      cuentaId: "222",
      baseDeDatos,
      credencial: { token: TOKEN_A, appSecret: APP_SECRET },
    });
    const fuente = await fuenteDe(c.id);
    expect(fuente.secretId).toBeTruthy();
    const guardado = (await secretos()).find((s) => s.id === fuente.secretId);
    expect(JSON.parse(guardado!.secret)).toEqual({ token: TOKEN_A, appSecret: APP_SECRET });
    const estado = await leerConexionMetaAdsPorSlug(baseDeDatos, c.slug);
    expect(estado?.conexion?.credencial).toBe("cliente");
    expect(JSON.stringify(estado)).not.toContain(TOKEN_A);
  });

  it("rotar con la misma cuenta: borra el secreto anterior y conserva los datos", async () => {
    const c = await nuevoCliente("111");
    await sembrarDatos(c.id);
    await conectarCuenta({
      clientId: c.id,
      cuentaId: "111",
      baseDeDatos,
      credencial: { token: TOKEN_A },
    });
    const anterior = (await fuenteDe(c.id)).secretId!;
    await conectarCuenta({
      clientId: c.id,
      cuentaId: "111",
      baseDeDatos,
      credencial: { token: TOKEN_B },
    });
    const nuevo = (await fuenteDe(c.id)).secretId!;
    expect(nuevo).not.toBe(anterior);
    expect(await existeSecreto(anterior)).toBe(false);
    expect(await existeSecreto(nuevo)).toBe(true);
    expect(await filasDeTodas(c.id)).toBeGreaterThan(0);
  });

  it("undefined conserva la credencial; 'agencia' la quita y borra el secreto", async () => {
    const c = await nuevoCliente("111");
    await conectarCuenta({
      clientId: c.id,
      cuentaId: "111",
      baseDeDatos,
      credencial: { token: TOKEN_A },
    });
    const id = (await fuenteDe(c.id)).secretId!;
    await conectarCuenta({ clientId: c.id, cuentaId: "111", baseDeDatos });
    expect((await fuenteDe(c.id)).secretId).toBe(id);
    await conectarCuenta({ clientId: c.id, cuentaId: "111", baseDeDatos, credencial: "agencia" });
    expect((await fuenteDe(c.id)).secretId).toBeNull();
    expect(await existeSecreto(id)).toBe(false);
  });

  it("cambiar de cuenta vacía todas las tablas meta_ads_* del cliente", async () => {
    const a = await nuevoCliente("111");
    const b = await nuevoCliente("111");
    await sembrarDatos(a.id);
    await sembrarDatos(b.id);
    const antesB = await filasDeTodas(b.id);
    await conectarCuenta({ clientId: a.id, cuentaId: "999", baseDeDatos });
    expect(await filasDeTodas(a.id)).toBe(0);
    expect(await filasDeTodas(b.id)).toBe(antesB);
  });
});

describe("fuenteMetaAdsDeCliente", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockImplementation(
      async () => new Response(JSON.stringify({ data: [] }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());
  const cabecera = (i: number) =>
    (fetchMock.mock.calls[i]![1] as RequestInit).headers as Record<string, string>;

  it("sin secreto usa el token de la agencia", async () => {
    const c = await nuevoCliente("111");
    await (await fuenteMetaAdsDeCliente(baseDeDatos, c.id)).listarCuentas();
    expect(cabecera(0).Authorization).toBe(`Bearer ${entorno.token}`);
  });

  it("con secreto usa el token del cliente y su appsecret_proof", async () => {
    const c = await nuevoCliente("111");
    await conectarCuenta({
      clientId: c.id,
      cuentaId: "111",
      baseDeDatos,
      credencial: { token: TOKEN_A, appSecret: APP_SECRET },
    });
    await (await fuenteMetaAdsDeCliente(baseDeDatos, c.id)).listarCuentas();
    expect(cabecera(0).Authorization).toBe(`Bearer ${TOKEN_A}`);
    const url = new URL(String(fetchMock.mock.calls[0]![0]));
    expect(url.searchParams.get("appsecret_proof")).toBe(
      createHmac("sha256", APP_SECRET).update(TOKEN_A).digest("hex"),
    );
    expect(url.toString()).not.toContain(TOKEN_A);
  });

  it("secreto inexistente o corrupto: ErrorMetaAds sin su contenido", async () => {
    const c = await nuevoCliente("111");
    await conectarCuenta({
      clientId: c.id,
      cuentaId: "111",
      baseDeDatos,
      credencial: { token: TOKEN_A },
    });
    const id = (await fuenteDe(c.id)).secretId!;
    await pg.query(`UPDATE vault.secrets SET secret = $1 WHERE id = $2`, [
      "no-json-" + TOKEN_B,
      id,
    ]);
    const corrupto = await fuenteMetaAdsDeCliente(baseDeDatos, c.id).catch((e: unknown) => e);
    expect(corrupto).toBeInstanceOf(ErrorMetaAds);
    expect((corrupto as ErrorMetaAds).tipo).toBe("credenciales");
    expect((corrupto as ErrorMetaAds).message).toMatch(/no está disponible/);
    expect((corrupto as ErrorMetaAds).message).not.toContain(TOKEN_B);

    await pg.query(`DELETE FROM vault.secrets WHERE id = $1`, [id]);
    await expect(fuenteMetaAdsDeCliente(baseDeDatos, c.id)).rejects.toMatchObject({
      tipo: "credenciales",
    });
  });
});

describe("appsecret_proof y secreto fuera de URL y errores", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("va en todas las peticiones, también en paging.next", async () => {
    const proof = createHmac("sha256", APP_SECRET).update(TOKEN_A).digest("hex");
    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: [],
            paging: {
              next:
                "https://graph.facebook.com/v26.0/me/adaccounts?after=X&access_token=" + TOKEN_A,
            },
          }),
        ),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [] })));
    await crearFuenteMetaAds({ token: TOKEN_A, appSecret: APP_SECRET }).listarCuentas();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (const [url, init] of fetchMock.mock.calls) {
      const u = new URL(String(url));
      expect(u.searchParams.get("appsecret_proof")).toBe(proof);
      expect(u.searchParams.has("access_token")).toBe(false);
      expect(String(url)).not.toContain(TOKEN_A);
      expect(((init as RequestInit).headers as Record<string, string>).Authorization).toBe(
        `Bearer ${TOKEN_A}`,
      );
    }
  });

  it("sin appSecret no se envía appsecret_proof", async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ data: [] })));
    await crearFuenteMetaAds({ token: TOKEN_A }).listarCuentas();
    expect(new URL(String(fetchMock.mock.calls[0]![0])).searchParams.has("appsecret_proof")).toBe(
      false,
    );
  });

  it("token inválido de cliente: mensaje del cliente, sin token ni appSecret", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { code: 190, message: TOKEN_A } }), { status: 400 }),
    );
    const error = await crearFuenteMetaAds({ token: TOKEN_A, appSecret: APP_SECRET })
      .listarCuentas()
      .then(
        () => new ErrorMetaAds("no falló", "desconocido"),
        (e: unknown) => e as ErrorMetaAds,
      );
    expect(error.message).toBe(
      "El token de Meta de este cliente no es válido o caducó. Pide uno nuevo al cliente y actualízalo en Conexiones.",
    );
    expect(error.message).not.toContain("META_SYSTEM_USER_TOKEN");
    expect(JSON.stringify(error)).not.toContain(TOKEN_A);
    expect(error.message + error.stack).not.toContain(APP_SECRET);
  });

  it("token de agencia inválido sigue mencionando META_SYSTEM_USER_TOKEN", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { code: 190 } }), { status: 400 }),
    );
    await expect(
      crearFuenteMetaAds("TOKEN_AGENCIA_1234567890abcdef").listarCuentas(),
    ).rejects.toThrow(/META_SYSTEM_USER_TOKEN/);
  });
});
