import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import type { Ga4Consulta, Ga4FilaDiaria, Ga4Pagina } from "@/lib/contracts";
import type { ConsultaTotalesGa4, FuenteGa4Extendida } from "./ga4";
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
  vistasProducto: 0,
  agregadosCarrito: 0,
  agregadosFavoritos: 0,
  iniciosCheckout: 0,
  tiempoInteraccionSeg: 30,
});

/** Fuente falsa: devuelve las filas dadas que caen en el rango y registra las consultas. */
function fuenteFalsa(filas: Ga4FilaDiaria[] | Error, paginas: Ga4Pagina[] = []) {
  const consultas: Ga4Consulta[] = [];
  const consultasTotales: ConsultaTotalesGa4[] = [];
  const fuente: FuenteGa4Extendida = {
    listarPropiedades: async () => [],
    obtenerTotales: async (c) => {
      consultasTotales.push(c);
      return {
        zonaHoraria: "Europe/Madrid",
        // El histórico (el primero) vale 1000/400; el resto, 100+i / 40+i (distintos entre sí).
        usuarios: c.rangos.map((r, i) =>
          i === 0
            ? { ...r, usuariosActivos: 1000, usuariosOrganicos: 400 }
            : { ...r, usuariosActivos: 100 + i, usuariosOrganicos: 40 + i },
        ),
        paginas,
      };
    },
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
  return { fuente, consultas, consultasTotales };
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

describe("sincronizarGa4: embudo", () => {
  it("guarda las columnas del embudo", async () => {
    const clientId = await nuevoCliente();
    const { fuente } = fuenteFalsa([
      {
        ...fila("2026-11-25"),
        vistasProducto: 100,
        agregadosCarrito: 30,
        agregadosFavoritos: 7,
        iniciosCheckout: 12,
      },
    ]);
    await sincronizarGa4({
      clientId,
      fuente,
      baseDeDatos,
      ahora: new Date("2026-11-26T10:00:00Z"),
    });
    const [guardada] = await filasDe(clientId);
    expect(guardada).toMatchObject({
      itemViews: 100,
      addToCarts: 30,
      addToWishlists: 7,
      beginCheckouts: 12,
    });
  });
});

describe("sincronizarGa4", () => {
  it("primera sincronización: rellena el histórico completo hasta hoy", async () => {
    const clientId = await nuevoCliente();
    const { fuente, consultas } = fuenteFalsa([fila("2026-11-25"), fila("2026-11-26")]);

    const r = await sincronizarGa4({ clientId, fuente, baseDeDatos, ahora: AHORA });

    expect(r).toEqual({ desde: "2025-12-01", hasta: "2026-11-26", filas: 2 });
    expect(consultas[0]).toMatchObject({ propiedadId: "111111111", desde: "2025-12-01" });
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
    // Sesiones negativas violan el CHECK de la tabla DESPUÉS del DELETE.
    const { fuente } = fuenteFalsa([{ ...fila("2026-11-26"), sesiones: -1 }]);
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
  it("dos sincronizaciones simultáneas del mismo cliente no duplican datos", async () => {
    const clientId = await nuevoCliente();
    const datos = [fila("2026-11-25"), fila("2026-11-26")];
    const resultados = await Promise.allSettled([
      sincronizarGa4({ clientId, fuente: fuenteFalsa(datos).fuente, baseDeDatos, ahora: AHORA }),
      sincronizarGa4({ clientId, fuente: fuenteFalsa(datos).fuente, baseDeDatos, ahora: AHORA }),
    ]);
    // La segunda puede abortar porque la primera ya escribió el histórico (cambió bajo el lock).
    expect(resultados.some((r) => r.status === "fulfilled")).toBe(true);
    expect(await filasDe(clientId)).toHaveLength(2);
    expect(await totalesDe(clientId)).toHaveLength(11);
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
    const fuente: FuenteGa4Extendida = {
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
    // La config ya no es la de esta sync: el error no se escribe en la conexión nueva.
    expect(origen.lastSyncError).toBeNull();
  });

  it("una sync de la propiedad A que aborta tras cambiar a B no deja lastSyncError en B", async () => {
    const clientId = await nuevoCliente();
    const base = fuenteFalsa([fila("2026-11-25")]).fuente;
    const fuente: FuenteGa4Extendida = {
      ...base,
      obtenerDiario: async (c) => {
        const snapshot = await base.obtenerDiario(c);
        // Cambio de propiedad a B, tal como lo deja conectarPropiedad.
        await baseDeDatos
          .update(schema.dataSources)
          .set({
            config: { kind: "ga4", propertyId: "222222222" },
            lastSyncedAt: null,
            lastSyncError: null,
          })
          .where(eq(schema.dataSources.clientId, clientId));
        return snapshot;
      },
    };
    const consola = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(sincronizarGa4({ clientId, fuente, baseDeDatos, ahora: AHORA })).rejects.toThrow(
      /configuración de GA4 cambió/,
    );
    consola.mockRestore();

    const origen = await fuenteDe(clientId);
    expect(origen.config).toEqual({ kind: "ga4", propertyId: "222222222" });
    expect(origen.lastSyncError).toBeNull();
  });
});

describe("sincronizarGa4: orden entre sincronizaciones", () => {
  it("la más vieja que escribe la última no pisa a la más nueva", async () => {
    const clientId = await nuevoCliente();
    const nueva = fuenteFalsa([fila("2026-11-25", "Direct", 99)]).fuente;
    const base = fuenteFalsa([fila("2026-11-25", "Direct", 1)]).fuente;
    // Mientras la vieja espera a GA4, la nueva termina de escribir.
    const vieja: FuenteGa4Extendida = {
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
    const vieja: FuenteGa4Extendida = {
      listarPropiedades: async () => [],
      obtenerTotales: nueva.obtenerTotales,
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

const filaBd = (clientId: string, date: string) => ({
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
});
const totalesDe = (clientId: string) =>
  baseDeDatos.select().from(schema.ga4Totales).where(eq(schema.ga4Totales.clientId, clientId));
const paginasDe = (clientId: string) =>
  baseDeDatos.select().from(schema.ga4Paginas).where(eq(schema.ga4Paginas.clientId, clientId));

const pagina = (ruta: string, vistas: number, titulo = "T"): Ga4Pagina => ({
  ruta,
  titulo,
  vistas,
  usuariosActivos: 5,
  tiempoInteraccionSeg: 10,
});

const TIPOS_ESPERADOS = [
  "historico",
  ...["7d", "28d", "90d", "este_mes", "mes_pasado"].flatMap((p) => [
    `${p}:actual`,
    `${p}:anterior`,
  ]),
].sort();

describe("sincronizarGa4: totales, páginas e histórico", () => {
  it("pide cada rango una sola vez aunque lo compartan dos presets y guarda una fila por tipo", async () => {
    const clientId = await nuevoCliente();
    // Ayer = 28 nov: "este_mes" (1-28 nov) y "28d" tienen el mismo periodo actual.
    const ahora = new Date("2026-11-29T10:00:00Z");
    const { fuente, consultasTotales } = fuenteFalsa([]);
    await sincronizarGa4({ clientId, fuente, baseDeDatos, ahora });

    const pedidos = consultasTotales[0]!.rangos.map((r) => `${r.desde}|${r.hasta}`);
    expect(new Set(pedidos).size).toBe(pedidos.length);
    const totales = await totalesDe(clientId);
    expect(totales).toHaveLength(11);
    expect(totales.map((t) => t.tipo).sort()).toEqual(TIPOS_ESPERADOS);
    // Hay tipos que comparten rango: más filas que rangos pedidos.
    expect(pedidos.length).toBeLessThan(11);
    const m = totales.find((t) => t.tipo === "28d:actual")!;
    const e = totales.find((t) => t.tipo === "este_mes:actual")!;
    expect([m.desde, m.hasta]).toEqual([e.desde, e.hasta]);
    expect(m.activeUsers).toBe(e.activeUsers);
  });

  it("guarda 3 filas de totales con zona horaria y las páginas del periodo actual", async () => {
    const clientId = await nuevoCliente();
    const { fuente, consultasTotales } = fuenteFalsa(
      [fila("2026-11-25")],
      [pagina("/", 50), pagina("/a", 10)],
    );
    await sincronizarGa4({ clientId, fuente, baseDeDatos, ahora: AHORA });

    // Periodo actual de 28d: 28 días que terminan ayer (25 nov). Páginas: solo el 28d:actual.
    expect(consultasTotales[0]!.propiedadId).toBe("111111111");
    expect(consultasTotales[0]!.rangoPaginas).toEqual({ desde: "2026-10-29", hasta: "2026-11-25" });
    expect(consultasTotales[0]!.rangos[0]).toEqual({ desde: "2025-12-01", hasta: "2026-11-26" });
    const totales = await totalesDe(clientId);
    expect(totales.map((t) => t.tipo).sort()).toEqual(TIPOS_ESPERADOS);
    const hist = totales.find((t) => t.tipo === "historico")!;
    expect(hist).toMatchObject({
      desde: "2025-12-01",
      hasta: "2026-11-26",
      activeUsers: 1000,
      organicActiveUsers: 400,
      timeZone: "Europe/Madrid",
    });
    const paginas = await paginasDe(clientId);
    expect(paginas.map((p) => p.path).sort()).toEqual(["/", "/a"]);
    expect(paginas[0]).toMatchObject({ desde: "2026-10-29", hasta: "2026-11-25" });
  });

  it("une rutas repetidas (varios títulos) para respetar la clave primaria", async () => {
    const clientId = await nuevoCliente();
    const { fuente } = fuenteFalsa(
      [],
      [pagina("/", 50, "Inicio"), pagina("/", 70, "Home"), pagina("/b", 1)],
    );
    await sincronizarGa4({ clientId, fuente, baseDeDatos, ahora: AHORA });
    const raiz = (await paginasDe(clientId)).find((p) => p.path === "/")!;
    expect(raiz).toMatchObject({ views: 120, title: "Home", activeUsers: 5 });
  });

  it("con histórico completo la siguiente sync es incremental y reemplaza totales y páginas", async () => {
    const clientId = await nuevoCliente();
    await sincronizarGa4({
      clientId,
      fuente: fuenteFalsa([fila("2026-11-20")], [pagina("/viejo", 1)]).fuente,
      baseDeDatos,
      ahora: AHORA,
    });
    const { fuente, consultas, consultasTotales } = fuenteFalsa([], [pagina("/nuevo", 2)]);
    await sincronizarGa4({ clientId, fuente, baseDeDatos, ahora: DESPUES });

    expect(consultas[0]!.desde).toBe("2026-11-23");
    expect(consultasTotales[0]!.rangos[0]).toEqual({ desde: "2025-12-01", hasta: "2026-11-27" });
    expect((await paginasDe(clientId)).map((p) => p.path)).toEqual(["/nuevo"]);
    expect(await totalesDe(clientId)).toHaveLength(11);
  });

  it("si el histórico guardado empieza más tarde de lo necesario vuelve a rellenar", async () => {
    const clientId = await nuevoCliente();
    await sincronizarGa4({
      clientId,
      fuente: fuenteFalsa([]).fuente,
      baseDeDatos,
      ahora: AHORA,
    });
    // Simula un cliente antiguo con solo 91 días de histórico.
    await baseDeDatos
      .update(schema.ga4Totales)
      .set({ desde: "2026-08-28" })
      .where(
        and(eq(schema.ga4Totales.clientId, clientId), eq(schema.ga4Totales.tipo, "historico")),
      );

    const { fuente, consultas } = fuenteFalsa([]);
    await sincronizarGa4({ clientId, fuente, baseDeDatos, ahora: DESPUES });
    expect(consultas[0]!.desde).toBe("2025-12-01");
  });

  it("ventana móvil: el histórico empieza siempre en inicioHistorico", async () => {
    const clientId = await nuevoCliente();
    await sincronizarGa4({ clientId, fuente: fuenteFalsa([]).fuente, baseDeDatos, ahora: AHORA });
    await baseDeDatos
      .update(schema.ga4Totales)
      .set({ desde: "2025-06-01" })
      .where(
        and(eq(schema.ga4Totales.clientId, clientId), eq(schema.ga4Totales.tipo, "historico")),
      );

    const { fuente, consultas, consultasTotales } = fuenteFalsa([]);
    await sincronizarGa4({ clientId, fuente, baseDeDatos, ahora: DESPUES });
    expect(consultas[0]!.desde).toBe("2026-11-23");
    expect(consultasTotales[0]!.rangos[0]!.desde).toBe("2025-12-01");
    expect((await totalesDe(clientId)).find((t) => t.tipo === "historico")!.desde).toBe(
      "2025-12-01",
    );
  });

  it("borra de ga4_daily lo anterior a inicioHistorico solo del cliente sincronizado", async () => {
    const clientId = await nuevoCliente();
    const otro = await nuevoCliente();
    await baseDeDatos
      .insert(schema.ga4Daily)
      .values([filaBd(clientId, "2025-11-30"), filaBd(otro, "2025-11-30")]);
    await sincronizarGa4({ clientId, fuente: fuenteFalsa([]).fuente, baseDeDatos, ahora: AHORA });
    expect(await filasDe(clientId)).toHaveLength(0);
    expect(await filasDe(otro)).toHaveLength(1);
  });

  it("guarda moneda y synced_at = ahora en los totales", async () => {
    const clientId = await nuevoCliente();
    await sincronizarGa4({ clientId, fuente: fuenteFalsa([]).fuente, baseDeDatos, ahora: AHORA });
    for (const t of await totalesDe(clientId)) {
      expect(t.currency).toBe("EUR");
      expect(t.syncedAt.toISOString()).toBe(AHORA.toISOString());
    }
  });

  it("aborta si el histórico guardado cambió mientras se esperaba a GA4", async () => {
    const clientId = await nuevoCliente();
    await sincronizarGa4({ clientId, fuente: fuenteFalsa([]).fuente, baseDeDatos, ahora: AHORA });
    const base = fuenteFalsa([fila("2026-11-26")]);
    const fuente: FuenteGa4Extendida = {
      ...base.fuente,
      obtenerTotales: async (c) => {
        await baseDeDatos
          .update(schema.ga4Totales)
          .set({ desde: "2025-12-02" })
          .where(
            and(eq(schema.ga4Totales.clientId, clientId), eq(schema.ga4Totales.tipo, "historico")),
          );
        return base.fuente.obtenerTotales(c);
      },
    };
    const consola = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(sincronizarGa4({ clientId, fuente, baseDeDatos, ahora: DESPUES })).rejects.toThrow(
      /cambiaron durante la sincronización/,
    );
    consola.mockRestore();
    expect(await filasDe(clientId)).toHaveLength(0);
  });

  it("si la configuración cambió durante la sync no escribe totales ni páginas", async () => {
    const clientId = await nuevoCliente();
    const base = fuenteFalsa([fila("2026-11-25")], [pagina("/", 1)]);
    const fuente: FuenteGa4Extendida = {
      ...base.fuente,
      obtenerTotales: async (c) => {
        const r = await base.fuente.obtenerTotales(c);
        await baseDeDatos
          .update(schema.dataSources)
          .set({ config: { kind: "ga4", propertyId: "999999999" } })
          .where(eq(schema.dataSources.clientId, clientId));
        return r;
      },
    };
    const consola = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(sincronizarGa4({ clientId, fuente, baseDeDatos, ahora: AHORA })).rejects.toThrow(
      /cambió durante la sincronización/,
    );
    consola.mockRestore();
    expect(await totalesDe(clientId)).toHaveLength(0);
    expect(await paginasDe(clientId)).toHaveLength(0);
    expect(await filasDe(clientId)).toHaveLength(0);
  });
});
