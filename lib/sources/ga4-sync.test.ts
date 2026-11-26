import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import type { FuenteGa4, Ga4Consulta, Ga4FilaDiaria } from "@/lib/contracts";
import { ErrorGa4 } from "./ga4-errores";
import { sincronizarGa4 } from "./ga4-sync";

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
async function nuevoCliente(conGa4 = true) {
  const slug = `cliente-${++contador}`;
  const [cliente] = await baseDeDatos
    .insert(schema.clients)
    .values({ name: slug, slug })
    .returning();
  if (conGa4) {
    await baseDeDatos.insert(schema.dataSources).values({
      clientId: cliente!.id,
      kind: "ga4",
      config: { kind: "ga4", propertyId: "111111111" },
    });
  }
  return cliente!.id;
}

const fila = (fecha: string, canal = "Direct", sesiones = 10): Ga4FilaDiaria => ({
  fecha,
  canal,
  campana: "(not set)",
  sesiones,
  usuariosActivos: 5,
  usuariosNuevos: 3,
  sesionesConInteraccion: 4,
  eventosClave: 1,
  transacciones: 0,
  ingresos: 0,
  tiempoInteraccionSeg: 30,
});

/** Fuente falsa: devuelve las filas dadas que caen en el rango y registra las consultas. */
function fuenteFalsa(filas: Ga4FilaDiaria[] | Error) {
  const consultas: Ga4Consulta[] = [];
  const fuente: FuenteGa4 = {
    listarPropiedades: async () => [],
    obtenerDiario: async (c) => {
      consultas.push(c);
      if (filas instanceof Error) throw filas;
      return {
        propiedadId: c.propiedadId,
        moneda: "EUR",
        zonaHoraria: "Europe/Madrid",
        desde: c.desde,
        hasta: c.hasta,
        filas: filas.filter((f) => f.fecha >= c.desde && f.fecha <= c.hasta),
        paginas: [],
        usuariosActivosTotales: 1,
        obtenidoEn: new Date().toISOString(),
      };
    },
  };
  return { fuente, consultas };
}

const filasDe = (clientId: string) =>
  baseDeDatos.select().from(schema.ga4Daily).where(eq(schema.ga4Daily.clientId, clientId));
const fuenteDe = async (clientId: string) =>
  (
    await baseDeDatos
      .select()
      .from(schema.dataSources)
      .where(and(eq(schema.dataSources.clientId, clientId), eq(schema.dataSources.kind, "ga4")))
  )[0]!;

const AHORA = new Date("2026-11-26T10:00:00Z");
const DESPUES = new Date("2026-11-27T08:00:00Z");

describe("sincronizarGa4", () => {
  it("primera sincronización: últimos 90 días hasta hoy", async () => {
    const clientId = await nuevoCliente();
    const { fuente, consultas } = fuenteFalsa([fila("2026-11-25"), fila("2026-11-26")]);

    const r = await sincronizarGa4({ clientId, fuente, baseDeDatos, ahora: AHORA });

    expect(r).toEqual({ desde: "2026-08-28", hasta: "2026-11-26", filas: 2 });
    expect(consultas[0]).toMatchObject({ propiedadId: "111111111", desde: "2026-08-28" });
    expect(await filasDe(clientId)).toHaveLength(2);
    const origen = await fuenteDe(clientId);
    expect(origen.lastSyncedAt?.toISOString()).toBe(AHORA.toISOString());
    expect(origen.lastSyncError).toBeNull();
  });

  it("incremental: solapa 3 días y no duplica filas", async () => {
    const clientId = await nuevoCliente();
    const datos = [fila("2026-11-20"), fila("2026-11-23"), fila("2026-11-24", "Direct", 10)];
    await sincronizarGa4({
      clientId,
      fuente: fuenteFalsa(datos).fuente,
      baseDeDatos,
      ahora: AHORA,
    });

    const nuevos = [...datos.slice(0, 2), fila("2026-11-24", "Direct", 99), fila("2026-11-27")];
    const { fuente, consultas } = fuenteFalsa(nuevos);
    const r = await sincronizarGa4({ clientId, fuente, baseDeDatos, ahora: DESPUES });

    // lastSyncedAt = 26 → desde 23.
    expect(r).toMatchObject({ desde: "2026-11-23", hasta: "2026-11-27", filas: 3 });
    expect(consultas[0]!.desde).toBe("2026-11-23");
    const filas = await filasDe(clientId);
    expect(filas).toHaveLength(4);
    expect(filas.find((f) => f.date === "2026-11-24")!.sessions).toBe(99);
  });

  it("reemplaza filas que GA4 ya no devuelve dentro del rango y respeta las anteriores", async () => {
    const clientId = await nuevoCliente();
    await sincronizarGa4({
      clientId,
      fuente: fuenteFalsa([fila("2026-11-10"), fila("2026-11-24", "Email")]).fuente,
      baseDeDatos,
      ahora: AHORA,
    });
    await sincronizarGa4({
      clientId,
      fuente: fuenteFalsa([fila("2026-11-25")]).fuente,
      baseDeDatos,
      ahora: DESPUES,
    });
    const fechas = (await filasDe(clientId)).map((f) => f.date).sort();
    // El 24 (dentro del rango) desapareció; el 10 (fuera) se conserva.
    expect(fechas).toEqual(["2026-11-10", "2026-11-25"]);
  });

  it("si la fuente falla: no cambia datos y guarda lastSyncError", async () => {
    const clientId = await nuevoCliente();
    await sincronizarGa4({
      clientId,
      fuente: fuenteFalsa([fila("2026-11-25")]).fuente,
      baseDeDatos,
      ahora: AHORA,
    });
    const falla = fuenteFalsa(
      new ErrorGa4("Se agotó la cuota de la API de Google Analytics.", "cuota"),
    );

    await expect(
      sincronizarGa4({ clientId, fuente: falla.fuente, baseDeDatos, ahora: DESPUES }),
    ).rejects.toThrow(/cuota/);

    expect(await filasDe(clientId)).toHaveLength(1);
    const origen = await fuenteDe(clientId);
    expect(origen.lastSyncError).toMatch(/cuota/);
    expect(origen.lastSyncedAt?.toISOString()).toBe(AHORA.toISOString());
  });

  it("si falla la base a mitad de la transacción hace rollback y oculta el detalle", async () => {
    const clientId = await nuevoCliente();
    await sincronizarGa4({
      clientId,
      fuente: fuenteFalsa([fila("2026-11-25")]).fuente,
      baseDeDatos,
      ahora: AHORA,
    });
    // Ingresos negativos violan el CHECK de la tabla DESPUÉS del DELETE.
    const { fuente } = fuenteFalsa([{ ...fila("2026-11-26"), ingresos: -1 }]);
    const consola = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(sincronizarGa4({ clientId, fuente, baseDeDatos, ahora: DESPUES })).rejects.toThrow(
      /No se pudo completar la sincronización/,
    );
    consola.mockRestore();

    // El DELETE del rango (23-27 nov) se revirtió: sigue la fila del 25.
    expect((await filasDe(clientId)).map((f) => f.date)).toEqual(["2026-11-25"]);
    expect((await fuenteDe(clientId)).lastSyncError).toMatch(/No se pudo completar/);
  });

  it("cliente sin fuente GA4: error claro", async () => {
    const clientId = await nuevoCliente(false);
    await expect(
      sincronizarGa4({ clientId, fuente: fuenteFalsa([]).fuente, baseDeDatos, ahora: AHORA }),
    ).rejects.toThrow(/no tiene una fuente GA4 activa/);
  });

  it("no toca datos de otros clientes", async () => {
    const a = await nuevoCliente();
    const b = await nuevoCliente();
    await sincronizarGa4({
      clientId: b,
      fuente: fuenteFalsa([fila("2026-11-25")]).fuente,
      baseDeDatos,
      ahora: AHORA,
    });
    await sincronizarGa4({
      clientId: a,
      fuente: fuenteFalsa([fila("2026-11-25", "Email")]).fuente,
      baseDeDatos,
      ahora: AHORA,
    });
    expect(await filasDe(b)).toHaveLength(1);
    expect((await filasDe(b))[0]!.channel).toBe("Direct");
    expect((await fuenteDe(b)).lastSyncedAt).not.toBeNull();
  });
});

describe("sincronizarGa4: concurrencia, lotes y logs", () => {
  it("dos sincronizaciones simultáneas del mismo cliente terminan bien sin duplicados", async () => {
    const clientId = await nuevoCliente();
    const datos = [fila("2026-11-25"), fila("2026-11-26")];
    const resultados = await Promise.all([
      sincronizarGa4({ clientId, fuente: fuenteFalsa(datos).fuente, baseDeDatos, ahora: AHORA }),
      sincronizarGa4({ clientId, fuente: fuenteFalsa(datos).fuente, baseDeDatos, ahora: AHORA }),
    ]);
    expect(resultados).toHaveLength(2);
    expect(await filasDe(clientId)).toHaveLength(2);
    expect((await fuenteDe(clientId)).lastSyncError).toBeNull();
  });

  it("inserta en varios lotes cuando hay más de 1000 filas", async () => {
    const clientId = await nuevoCliente();
    const datos = Array.from({ length: 2500 }, (_, i) => fila("2026-11-25", `Canal ${i}`));
    const r = await sincronizarGa4({
      clientId,
      fuente: fuenteFalsa(datos).fuente,
      baseDeDatos,
      ahora: AHORA,
    });
    expect(r.filas).toBe(2500);
    expect(await filasDe(clientId)).toHaveLength(2500);
  });

  it("no registra el objeto de error completo (headers ni tokens)", async () => {
    const clientId = await nuevoCliente();
    const peligroso = Object.assign(new Error("boom"), {
      code: "500",
      config: { headers: { Authorization: "Bearer secreto-123" } },
    });
    const consola = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(
      sincronizarGa4({
        clientId,
        fuente: fuenteFalsa(peligroso).fuente,
        baseDeDatos,
        ahora: AHORA,
      }),
    ).rejects.toThrow();
    const registrado = JSON.stringify(consola.mock.calls);
    consola.mockRestore();
    expect(registrado).not.toContain("secreto-123");
    expect(registrado).not.toContain("Authorization");
    expect(registrado).not.toContain("boom");
    expect(registrado).toContain('"code":"500"');
  });
});

describe("sincronizarGa4: transacción corta", () => {
  it("si la fuente falla (paso 2) no se abre transacción ni se tocan filas", async () => {
    const clientId = await nuevoCliente();
    await sincronizarGa4({
      clientId,
      fuente: fuenteFalsa([fila("2026-11-25")]).fuente,
      baseDeDatos,
      ahora: AHORA,
    });
    const transaccion = vi.spyOn(baseDeDatos, "transaction");
    const consola = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(
      sincronizarGa4({
        clientId,
        fuente: fuenteFalsa(new ErrorGa4("Sin acceso.", "permiso")).fuente,
        baseDeDatos,
        ahora: DESPUES,
      }),
    ).rejects.toThrow(/Sin acceso/);

    expect(transaccion).not.toHaveBeenCalled();
    transaccion.mockRestore();
    consola.mockRestore();
    expect(await filasDe(clientId)).toHaveLength(1);
    expect((await fuenteDe(clientId)).lastSyncError).toBe("Sin acceso.");
  });

  it("si la config cambia entre leerla y escribir, aborta sin escribir", async () => {
    const clientId = await nuevoCliente();
    const base = fuenteFalsa([fila("2026-11-25")]).fuente;
    const fuente: FuenteGa4 = {
      ...base,
      obtenerDiario: async (c) => {
        const snapshot = await base.obtenerDiario(c);
        // Otro proceso reconecta el cliente a otra propiedad mientras esperábamos a GA4.
        await baseDeDatos
          .update(schema.dataSources)
          .set({ config: { kind: "ga4", propertyId: "999999999" } })
          .where(eq(schema.dataSources.clientId, clientId));
        return snapshot;
      },
    };
    const consola = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(sincronizarGa4({ clientId, fuente, baseDeDatos, ahora: AHORA })).rejects.toThrow(
      /configuración de GA4 cambió/,
    );
    consola.mockRestore();

    expect(await filasDe(clientId)).toHaveLength(0);
    const origen = await fuenteDe(clientId);
    expect(origen.lastSyncedAt).toBeNull();
    expect(origen.lastSyncError).toMatch(/configuración de GA4 cambió/);
  });
});

describe("sincronizarGa4: orden entre sincronizaciones", () => {
  it("la más vieja que escribe la última no pisa a la más nueva", async () => {
    const clientId = await nuevoCliente();
    const nueva = fuenteFalsa([fila("2026-11-25", "Direct", 99)]).fuente;
    const base = fuenteFalsa([fila("2026-11-25", "Direct", 1)]).fuente;
    // Mientras la vieja espera a GA4, la nueva termina de escribir.
    const vieja: FuenteGa4 = {
      ...base,
      obtenerDiario: async (c) => {
        await sincronizarGa4({ clientId, fuente: nueva, baseDeDatos, ahora: DESPUES });
        return base.obtenerDiario(c);
      },
    };

    const r = await sincronizarGa4({ clientId, fuente: vieja, baseDeDatos, ahora: AHORA });

    expect(r).toMatchObject({ filas: 0, omitida: true });
    const filas = await filasDe(clientId);
    expect(filas).toHaveLength(1);
    expect(filas[0]!.sessions).toBe(99);
    expect((await fuenteDe(clientId)).lastSyncedAt?.toISOString()).toBe(DESPUES.toISOString());
  });

  it("un fallo tardío de una sync vieja no deja error sobre un éxito más reciente", async () => {
    const clientId = await nuevoCliente();
    const nueva = fuenteFalsa([fila("2026-11-25")]).fuente;
    const vieja: FuenteGa4 = {
      listarPropiedades: async () => [],
      obtenerDiario: async () => {
        await sincronizarGa4({ clientId, fuente: nueva, baseDeDatos, ahora: DESPUES });
        throw new ErrorGa4("Fallo tardío.", "otro");
      },
    };
    const consola = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(
      sincronizarGa4({ clientId, fuente: vieja, baseDeDatos, ahora: AHORA }),
    ).rejects.toThrow(/Fallo tardío/);
    consola.mockRestore();
    expect((await fuenteDe(clientId)).lastSyncError).toBeNull();
  });
});
