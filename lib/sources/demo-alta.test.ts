import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { altaClienteDemo } from "./demo-alta";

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

describe("altaClienteDemo", () => {
  it("crea el cliente y su fuente demo, y es idempotente", async () => {
    const a = await altaClienteDemo(baseDeDatos);
    const b = await altaClienteDemo(baseDeDatos);
    expect(b).toEqual(a);

    const clientes = await baseDeDatos
      .select()
      .from(schema.clients)
      .where(eq(schema.clients.slug, "beco-demo"));
    expect(clientes).toHaveLength(1);
    expect(clientes[0]!.name).toBe("BECO (demo)");

    const fuentes = await baseDeDatos
      .select()
      .from(schema.dataSources)
      .where(eq(schema.dataSources.clientId, a.clientId));
    expect(fuentes).toHaveLength(1);
    expect(fuentes[0]).toMatchObject({
      kind: "demo",
      config: { kind: "demo", escenario: "beco" },
      enabled: true,
      secretId: null,
    });
  });

  it("reactiva y corrige un cliente demo archivado o con la fuente desactivada", async () => {
    const { clientId } = await altaClienteDemo(baseDeDatos);
    await baseDeDatos
      .update(schema.clients)
      .set({ archivedAt: new Date(), name: "otro" })
      .where(eq(schema.clients.id, clientId));
    await baseDeDatos
      .update(schema.dataSources)
      .set({ enabled: false })
      .where(eq(schema.dataSources.clientId, clientId));

    await altaClienteDemo(baseDeDatos);

    const [cliente] = await baseDeDatos
      .select()
      .from(schema.clients)
      .where(eq(schema.clients.id, clientId));
    const [fuente] = await baseDeDatos
      .select()
      .from(schema.dataSources)
      .where(eq(schema.dataSources.clientId, clientId));
    expect(cliente).toMatchObject({ name: "BECO (demo)", archivedAt: null });
    expect(fuente!.enabled).toBe(true);
  });
});
