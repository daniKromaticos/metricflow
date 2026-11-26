import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { is } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import * as schema from "./schema";

// `.enableRLS()` devuelve un tipo Omit<...>: se filtra en runtime y se tipa como PgTable.
const tablas = Object.values(schema).filter((valor: unknown) =>
  is(valor, PgTable),
) as unknown as PgTable[];

const dirMigraciones = join(__dirname, "migrations");
const sqlMigraciones = readdirSync(dirMigraciones)
  .filter((archivo) => archivo.endsWith(".sql"))
  .map((archivo) => readFileSync(join(dirMigraciones, archivo), "utf8"))
  .join("\n");

describe("schema: regla no negociable de RLS", () => {
  it("define al menos las tablas iniciales", () => {
    const nombres = tablas.map((tabla) => getTableConfig(tabla).name);
    expect(nombres).toEqual(
      expect.arrayContaining(["clients", "data_sources", "reports", "client_rule_settings"]),
    );
  });

  it.each(tablas.map((tabla) => [getTableConfig(tabla).name, tabla] as const))(
    "%s tiene .enableRLS() en el schema",
    (_nombre, tabla) => {
      expect(getTableConfig(tabla).enableRLS).toBe(true);
    },
  );

  it("cada CREATE TABLE de las migraciones activa RLS", () => {
    const creadas = [...sqlMigraciones.matchAll(/CREATE TABLE "(\w+)"/g)].map((m) => m[1]);
    expect(creadas.length).toBeGreaterThan(0);
    for (const tabla of creadas) {
      expect(sqlMigraciones).toContain(`ALTER TABLE "${tabla}" ENABLE ROW LEVEL SECURITY`);
    }
  });

  it("ninguna migración crea políticas", () => {
    expect(sqlMigraciones).not.toMatch(/CREATE POLICY/i);
  });
});
