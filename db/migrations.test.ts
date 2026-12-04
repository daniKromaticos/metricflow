import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "./schema";

// Postgres real en memoria (WASM): aplica las migraciones versionadas tal cual irán a Supabase.
const pg = new PGlite();
const db = drizzle(pg, { schema });

beforeAll(async () => {
  // Simula lo que Supabase trae de fábrica: roles de la Data API con GRANT ALL por defecto
  // sobre public, y Vault.
  await pg.exec(`
    CREATE ROLE anon NOLOGIN;
    CREATE ROLE authenticated NOLOGIN;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
    CREATE SCHEMA vault;
    CREATE TABLE vault.secrets (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), secret text NOT NULL);
  `);
  await migrate(db, { migrationsFolder: join(__dirname, "migrations") });
});

afterAll(async () => {
  await pg.close();
});

let contador = 0;
async function nuevoCliente() {
  const slug = `cliente-${++contador}`;
  const [cliente] = await db.insert(schema.clients).values({ name: slug, slug }).returning();
  return cliente!;
}

async function nuevoSecreto(): Promise<string> {
  const { rows } = await pg.query<{ id: string }>(
    `INSERT INTO vault.secrets (secret) VALUES ('clave-de-prueba') RETURNING id`,
  );
  return rows[0]!.id;
}

async function existeSecreto(id: string): Promise<boolean> {
  const { rows } = await pg.query(`SELECT 1 FROM vault.secrets WHERE id = $1`, [id]);
  return rows.length > 0;
}

/** Drizzle envuelve el error de Postgres; la constraint violada está en `cause`. */
async function constraintViolada(promesa: Promise<unknown>): Promise<string | undefined> {
  try {
    await promesa;
  } catch (error) {
    const causa = (error as { cause?: { constraint?: string; message?: string } }).cause;
    return causa?.constraint ?? causa?.message;
  }
  throw new Error("se esperaba que la base rechazara la operación");
}

const algoliaConfig = {
  kind: "algolia" as const,
  appId: "APP",
  indexName: "productos",
  region: "us" as const,
};

describe("seguridad", () => {
  it("activa RLS en todas las tablas de public", async () => {
    const { rows } = await pg.query<{ relname: string; relrowsecurity: boolean }>(
      `SELECT c.relname, c.relrowsecurity FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind = 'r'`,
    );
    expect(rows.map((r) => r.relname).sort()).toEqual(
      [
        "client_logos",
        "client_rule_settings",
        "clients",
        "data_sources",
        "ga4_daily",
        "ga4_paginas",
        "ga4_totales",
        "meta_ads_alcance",
        "meta_ads_alcance_campana",
        "meta_ads_anuncios",
        "meta_ads_anuncios_diario",
        "meta_ads_anuncios_diario_cobertura",
        "meta_ads_anuncios_periodo",
        "meta_ads_campaigns",
        "meta_ads_daily",
        "usuarios",
        "usuarios_clientes",
        "reports",
      ].sort(),
    );
    expect(rows.every((r) => r.relrowsecurity)).toBe(true);
  });

  it("no hay ninguna política RLS", async () => {
    const { rows } = await pg.query(`SELECT 1 FROM pg_policies WHERE schemaname = 'public'`);
    expect(rows).toHaveLength(0);
  });

  it("anon y authenticated no tienen permisos sobre ninguna tabla", async () => {
    const { rows } = await pg.query(
      `SELECT grantee, table_name, privilege_type FROM information_schema.role_table_grants
       WHERE table_schema = 'public' AND grantee IN ('anon', 'authenticated')`,
    );
    expect(rows).toEqual([]);
  });

  it("las tablas futuras tampoco heredan permisos para anon y authenticated", async () => {
    await pg.exec(`CREATE TABLE public.tabla_futura (id int)`);
    const { rows } = await pg.query(
      `SELECT 1 FROM information_schema.role_table_grants
       WHERE table_name = 'tabla_futura' AND grantee IN ('anon', 'authenticated')`,
    );
    await pg.exec(`DROP TABLE public.tabla_futura`);
    expect(rows).toHaveLength(0);
  });
});

describe("clients", () => {
  it("rechaza slugs con formato inválido", async () => {
    expect(
      await constraintViolada(
        db.insert(schema.clients).values({ name: "X", slug: "Con Espacios" }),
      ),
    ).toBe("clients_slug_formato");
  });

  it("borrar un cliente borra en cascada fuentes, reportes y umbrales", async () => {
    const cliente = await nuevoCliente();
    await db.insert(schema.dataSources).values({
      clientId: cliente.id,
      kind: "demo",
      config: { kind: "demo", escenario: "base" },
    });
    await db.insert(schema.reports).values({
      clientId: cliente.id,
      periodStart: "2026-11-01",
      periodEnd: "2026-11-30",
      createdBy: "ana@agencia.com",
    });
    await db.insert(schema.clientRuleSettings).values({ clientId: cliente.id, ruleId: "ctr-bajo" });

    await db.delete(schema.clients).where(eq(schema.clients.id, cliente.id));

    for (const tabla of ["data_sources", "reports", "client_rule_settings"]) {
      const { rows } = await pg.query(`SELECT 1 FROM ${tabla} WHERE client_id = $1`, [cliente.id]);
      expect(rows, tabla).toHaveLength(0);
    }
  });
});

describe("data_sources", () => {
  it("acepta ga4 y demo sin secreto", async () => {
    const cliente = await nuevoCliente();
    await db.insert(schema.dataSources).values([
      { clientId: cliente.id, kind: "ga4", config: { kind: "ga4", propertyId: "123" } },
      { clientId: cliente.id, kind: "demo", config: { kind: "demo", escenario: "base" } },
    ]);
  });

  it("exige que config.kind coincida con el tipo de fuente", async () => {
    const cliente = await nuevoCliente();
    expect(
      await constraintViolada(
        db.insert(schema.dataSources).values({
          clientId: cliente.id,
          kind: "ga4",
          config: { kind: "demo", escenario: "base" },
        }),
      ),
    ).toBe("data_sources_config_coincide");
  });

  it.each([["{}"], ["[]"], ["null"]])("rechaza config %s sin `kind`", async (json) => {
    const cliente = await nuevoCliente();
    const error = await pg
      .query(`INSERT INTO data_sources (client_id, kind, config) VALUES ($1, 'ga4', $2::jsonb)`, [
        cliente.id,
        json,
      ])
      .then(
        () => undefined,
        (e: { constraint?: string }) => e.constraint,
      );
    expect(error).toBe("data_sources_config_coincide");
  });

  it("Algolia siempre guarda secret_id, Meta Ads opcional y el resto nunca", async () => {
    const cliente = await nuevoCliente();
    expect(
      await constraintViolada(
        db
          .insert(schema.dataSources)
          .values({ clientId: cliente.id, kind: "algolia", config: algoliaConfig }),
      ),
    ).toBe("data_sources_secreto_por_tipo");
    expect(
      await constraintViolada(
        db.insert(schema.dataSources).values({
          clientId: cliente.id,
          kind: "ga4",
          config: { kind: "ga4", propertyId: "123" },
          secretId: await nuevoSecreto(),
        }),
      ),
    ).toBe("data_sources_secreto_por_tipo");
    const conCredencial = await nuevoCliente();
    await db.insert(schema.dataSources).values({
      clientId: conCredencial.id,
      kind: "meta_ads",
      config: { kind: "meta_ads", adAccountId: "123" },
      secretId: await nuevoSecreto(),
    });
    const sinCredencial = await nuevoCliente();
    await db.insert(schema.dataSources).values({
      clientId: sinCredencial.id,
      kind: "meta_ads",
      config: { kind: "meta_ads", adAccountId: "456" },
    });
  });

  it("una sola fuente de cada tipo por cliente", async () => {
    const cliente = await nuevoCliente();
    const ga4 = {
      clientId: cliente.id,
      kind: "ga4" as const,
      config: { kind: "ga4" as const, propertyId: "1" },
    };
    await db.insert(schema.dataSources).values(ga4);
    expect(await constraintViolada(db.insert(schema.dataSources).values(ga4))).toBe(
      "data_sources_cliente_tipo",
    );
  });
});

describe("Vault: sin secretos huérfanos", () => {
  it("dos fuentes no pueden compartir el mismo secreto", async () => {
    const secretId = await nuevoSecreto();
    const [a, b] = [await nuevoCliente(), await nuevoCliente()];
    await db
      .insert(schema.dataSources)
      .values({ clientId: a.id, kind: "algolia", config: algoliaConfig, secretId });
    expect(
      await constraintViolada(
        db
          .insert(schema.dataSources)
          .values({ clientId: b.id, kind: "algolia", config: algoliaConfig, secretId }),
      ),
    ).toBe("data_sources_secret_id_unique");
  });

  it("nadie fuera del dueño puede ejecutar la función del trigger", async () => {
    const { rows } = await pg.query<{ publico: boolean }>(
      `SELECT has_function_privilege('anon', 'public.borrar_secreto_de_fuente()', 'EXECUTE') AS publico`,
    );
    expect(rows[0]!.publico).toBe(false);
  });

  async function fuenteAlgolia() {
    const cliente = await nuevoCliente();
    const secretId = await nuevoSecreto();
    const [fuente] = await db
      .insert(schema.dataSources)
      .values({ clientId: cliente.id, kind: "algolia", config: algoliaConfig, secretId })
      .returning();
    return { cliente, fuente: fuente!, secretId };
  }

  it("borrar la fuente borra su secreto", async () => {
    const { fuente, secretId } = await fuenteAlgolia();
    await db.delete(schema.dataSources).where(eq(schema.dataSources.id, fuente.id));
    expect(await existeSecreto(secretId)).toBe(false);
  });

  it("borrar el cliente borra el secreto en cascada", async () => {
    const { cliente, secretId } = await fuenteAlgolia();
    await db.delete(schema.clients).where(eq(schema.clients.id, cliente.id));
    expect(await existeSecreto(secretId)).toBe(false);
  });

  it("rotar el secret_id borra el anterior y conserva el nuevo", async () => {
    const { fuente, secretId } = await fuenteAlgolia();
    const nuevo = await nuevoSecreto();
    await db
      .update(schema.dataSources)
      .set({ secretId: nuevo })
      .where(eq(schema.dataSources.id, fuente.id));
    expect(await existeSecreto(secretId)).toBe(false);
    expect(await existeSecreto(nuevo)).toBe(true);
  });

  it("actualizar otra columna no toca el secreto", async () => {
    const { fuente, secretId } = await fuenteAlgolia();
    await db
      .update(schema.dataSources)
      .set({ enabled: false })
      .where(eq(schema.dataSources.id, fuente.id));
    expect(await existeSecreto(secretId)).toBe(true);
  });
});

describe("reports", () => {
  async function base() {
    const cliente = await nuevoCliente();
    return {
      clientId: cliente.id,
      periodStart: "2026-11-01",
      periodEnd: "2026-11-30",
      createdBy: "ana@agencia.com",
    };
  }

  it("nace pendiente y sin contenido", async () => {
    const [reporte] = await db
      .insert(schema.reports)
      .values(await base())
      .returning();
    expect(reporte!.status).toBe("pending");
    expect(reporte!.content).toBeNull();
  });

  it("completado exige contenido; pendiente o fallido lo prohíben", async () => {
    const datos = await base();
    expect(
      await constraintViolada(db.insert(schema.reports).values({ ...datos, status: "completed" })),
    ).toBe("reports_contenido_si_completado");
    expect(
      await constraintViolada(
        db.insert(schema.reports).values({ ...datos, status: "pending", content: { x: 1 } }),
      ),
    ).toBe("reports_contenido_si_completado");

    await db.insert(schema.reports).values({ ...datos, status: "failed", error: "timeout" });
    await db.insert(schema.reports).values({ ...datos, status: "completed", content: { x: 1 } });
  });

  it("rechaza un periodo invertido", async () => {
    const datos = await base();
    expect(
      await constraintViolada(
        db.insert(schema.reports).values({ ...datos, periodStart: "2026-12-01" }),
      ),
    ).toBe("reports_periodo_valido");
  });

  it.each([[{ inputTokens: -1 }], [{ outputTokens: -1 }], [{ costUsd: "-0.01" }]])(
    "rechaza costos negativos %o",
    async (costo) => {
      const datos = await base();
      expect(
        await constraintViolada(db.insert(schema.reports).values({ ...datos, ...costo })),
      ).toBe("reports_costo_no_negativo");
    },
  );
});

describe("ga4_daily", () => {
  const fila = (cliente: string, sesiones: number, ingresos: number) =>
    pg.query(
      `INSERT INTO ga4_daily (client_id, date, channel, campaign, sessions, active_users, new_users,
         engaged_sessions, key_events, transactions, revenue, currency)
       VALUES ($1, '2026-11-20', 'Direct', '(direct)', $2, 1, 1, 1, 0, 0, $3, 'USD')`,
      [cliente, sesiones, ingresos],
    );

  it("acepta ingresos negativos (reembolsos) y sigue rechazando sesiones negativas", async () => {
    const {
      rows: [cliente],
    } = await pg.query<{ id: string }>(
      `INSERT INTO clients (name, slug) VALUES ('Reembolsos', 'reembolsos') RETURNING id`,
    );
    await expect(fila(cliente!.id, 3, -35.5)).resolves.toBeDefined();
    await expect(fila(cliente!.id, -1, 10)).rejects.toThrow(/ga4_daily_no_negativos/);
    await pg.query(`DELETE FROM clients WHERE id = $1`, [cliente!.id]);
  });
});
