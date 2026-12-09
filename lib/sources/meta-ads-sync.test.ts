import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import {
  type FuenteMetaAds,
  type MetaAdsConsulta,
  type MetaAdsFilaDiaria,
  MetaAdsSnapshot,
  type MetaAnuncio,
  type MetaAnuncioDiario,
  type MetaAnuncioPeriodo,
  type MetaCampana,
} from "@/lib/contracts";
import { ErrorMetaAds } from "./meta-ads-errores";
import type { FuenteMetaAdsExtendida } from "./meta-ads";
import { leerSnapshotMetaAds } from "./meta-ads-lectura";
import { datosParaLog, hoyEnZona, rangoDiarioAnuncios, sincronizarMetaAds } from "./meta-ads-sync";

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
async function nuevoCliente(conMeta = true) {
  const slug = `meta-${++contador}`;
  const [cliente] = await baseDeDatos
    .insert(schema.clients)
    .values({ name: slug, slug })
    .returning();
  if (conMeta) {
    await baseDeDatos.insert(schema.dataSources).values({
      clientId: cliente!.id,
      kind: "meta_ads",
      config: { kind: "meta_ads", adAccountId: "1234567890" },
    });
  }
  return cliente!.id;
}

const fila = (fecha: string, campanaId = "111", gasto = 10): MetaAdsFilaDiaria => ({
  fecha,
  campanaId,
  campana: "Campaña",
  objetivo: "OUTCOME_SALES",
  gasto,
  impresiones: 1000,
  alcance: 800,
  clicsEnlace: 20,
  compras: 1,
  valorCompras: 50,
  leads: 0,
  clics: 30,
  visitasPaginaDestino: 15,
  visitasPerfilInstagram: 3,
  resultados: 15,
  tipoResultado: "actions:omni_landing_page_view",
});

/** Fuente falsa: devuelve las filas dadas que caen en el rango y un alcance por rango pedido. */
function fuenteFalsa(
  filas: MetaAdsFilaDiaria[] | Error,
  alAcabar?: () => Promise<void>,
  zona?: string,
  extra: {
    campanas?: MetaCampana[];
    alcanceCampanas?: Record<string, number>;
    /** Totales por anuncio: se devuelven una vez por cada rango de rangosAlcanceCampanas. */
    anunciosPeriodo?: Omit<MetaAnuncioPeriodo, "desde" | "hasta">[];
    anuncios?: MetaAnuncio[];
    /** Diario por anuncio: se devuelven solo los días de rangoAnunciosDiario. */
    anunciosDiario?: MetaAnuncioDiario[];
  } = {},
) {
  const consultas: MetaAdsConsulta[] = [];
  const fuente: FuenteMetaAds & { obtenerCuenta?: FuenteMetaAdsExtendida["obtenerCuenta"] } = {
    ...(zona ? { obtenerCuenta: async () => ({ moneda: "USD", zonaHoraria: zona }) } : {}),
    listarCuentas: async () => [],
    obtenerDiario: async (c) => {
      consultas.push(c);
      if (filas instanceof Error) throw filas;
      const snapshot = {
        cuentaId: c.cuentaId,
        moneda: "EUR",
        zonaHoraria: "Europe/Madrid",
        desde: c.desde,
        hasta: c.hasta,
        filas: filas.filter((f) => f.fecha >= c.desde && f.fecha <= c.hasta),
        alcancePorRango: [{ desde: c.desde, hasta: c.hasta }, ...c.rangosAlcance].map((r, i) => ({
          ...r,
          alcance: 1000 + i,
        })),
        campanas: extra.campanas ?? [],
        alcancePorCampana: (c.rangosAlcanceCampanas ?? []).flatMap((r) =>
          Object.entries(extra.alcanceCampanas ?? {}).map(([campanaId, alcance]) => ({
            campanaId,
            ...r,
            alcance,
          })),
        ),
        anunciosPorRango: (c.rangosAlcanceCampanas ?? []).flatMap((r) =>
          (extra.anunciosPeriodo ?? []).map((a) => ({ ...a, ...r })),
        ),
        anuncios: extra.anuncios ?? [],
        anunciosDiario: c.rangoAnunciosDiario
          ? (extra.anunciosDiario ?? []).filter(
              (a) =>
                a.fecha >= c.rangoAnunciosDiario!.desde && a.fecha <= c.rangoAnunciosDiario!.hasta,
            )
          : [],
        coberturaAnunciosDiario: c.rangoAnunciosDiario ?? null,
        obtenidoEn: new Date().toISOString(),
      };
      await alAcabar?.();
      return snapshot;
    },
  };
  return { fuente, consultas };
}

const filasDe = (clientId: string) =>
  baseDeDatos.select().from(schema.metaAdsDaily).where(eq(schema.metaAdsDaily.clientId, clientId));
const alcanceDe = (clientId: string) =>
  baseDeDatos
    .select()
    .from(schema.metaAdsAlcance)
    .where(eq(schema.metaAdsAlcance.clientId, clientId));
const fuenteDe = async (clientId: string) =>
  (
    await baseDeDatos
      .select()
      .from(schema.dataSources)
      .where(
        and(eq(schema.dataSources.clientId, clientId), eq(schema.dataSources.kind, "meta_ads")),
      )
  )[0]!;

const AHORA = new Date("2026-11-26T10:00:00Z");
const DESPUES = new Date("2026-11-27T08:00:00Z");

const alcanceCampanasDe = (clientId: string) =>
  baseDeDatos
    .select()
    .from(schema.metaAdsAlcanceCampana)
    .where(eq(schema.metaAdsAlcanceCampana.clientId, clientId));

const TIPOS_ESPERADOS = [
  "historico",
  ...["7d", "28d", "90d", "este_mes", "mes_pasado"].flatMap((p) => [
    `${p}:actual`,
    `${p}:anterior`,
  ]),
].sort();

const anuncioPeriodo = (
  id: string,
  gasto: number,
): Omit<MetaAnuncioPeriodo, "desde" | "hasta"> => ({
  anuncioId: id,
  anuncio: "Anuncio " + id,
  conjunto: "Conjunto",
  campanaId: "111",
  gasto,
  impresiones: 1000,
  alcance: 800,
  clicsEnlace: 20,
  clics: 30,
  compras: 2,
  valorCompras: 99.5,
  resultados: 2,
  tipoResultado: "actions:purchase",
});

describe("anuncios: guardar y leer", () => {
  const anuncios: MetaAnuncio[] = [
    {
      anuncioId: "9001",
      nombre: "Anuncio 9001",
      campanaId: "111",
      estado: "activa",
      miniatura: "https://scontent.xx.fbcdn.net/a.jpg?oh=1",
      miniaturaGrande: "https://scontent.xx.fbcdn.net/a-grande.jpg?oh=2",
      enlaces: {
        instagram: "https://www.instagram.com/p/AbCdEfG123/",
        facebook: "https://www.facebook.com/100000000000001_120000000000001",
        vistaPrevia: "https://fb.me/1AbCdEfGh",
      },
    },
    {
      anuncioId: "9002",
      nombre: "Anuncio 9002",
      campanaId: "111",
      estado: "en_pausa",
      miniatura: null,
      miniaturaGrande: null,
      enlaces: { instagram: null, facebook: null, vistaPrevia: null },
    },
  ];
  const extra = {
    anunciosPeriodo: [anuncioPeriodo("9001", 40.25), anuncioPeriodo("9002", 10)],
    anuncios,
  };

  it("ida y vuelta: lo guardado se lee igual en anunciosPorRango y anuncios", async () => {
    const clientId = await nuevoCliente();
    const { fuente, consultas } = fuenteFalsa([fila("2026-11-25")], undefined, undefined, extra);
    await sincronizarMetaAds({ clientId, fuente, baseDeDatos, ahora: AHORA });

    const periodo = await baseDeDatos
      .select()
      .from(schema.metaAdsAnunciosPeriodo)
      .where(eq(schema.metaAdsAnunciosPeriodo.clientId, clientId));
    // Una fila por (anuncio, tipo '<preset>:actual'): 2 anuncios x 5 presets.
    expect(periodo).toHaveLength(10);
    expect(new Set(periodo.map((a) => a.tipo))).toEqual(
      new Set(["7d", "28d", "90d", "este_mes", "mes_pasado"].map((p) => p + ":actual")),
    );

    const leido = await leerSnapshotMetaAds({ clientId, baseDeDatos });
    const s = leido!.snapshot;
    expect(s.anuncios).toEqual(anuncios);
    const rangos = consultas[0]!.rangosAlcanceCampanas ?? [];
    // Sin repetir (anuncio, rango): coincide con lo que devolvió la fuente.
    expect(s.anunciosPorRango).toHaveLength(rangos.length * 2);
    const r = rangos[0]!;
    expect(s.anunciosPorRango.find((a) => a.anuncioId === "9001" && a.desde === r.desde)).toEqual({
      ...anuncioPeriodo("9001", 40.25),
      ...r,
    });
  });

  it("una sincronización posterior reemplaza ambas tablas enteras", async () => {
    const clientId = await nuevoCliente();
    const primera = fuenteFalsa([fila("2026-11-25")], undefined, undefined, extra);
    await sincronizarMetaAds({ clientId, fuente: primera.fuente, baseDeDatos, ahora: AHORA });
    const segunda = fuenteFalsa([fila("2026-11-25")], undefined, undefined, {
      anunciosPeriodo: [anuncioPeriodo("9002", 5)],
      anuncios: [anuncios[1]!],
    });
    await sincronizarMetaAds({ clientId, fuente: segunda.fuente, baseDeDatos, ahora: DESPUES });

    const s = (await leerSnapshotMetaAds({ clientId, baseDeDatos }))!.snapshot;
    expect(s.anuncios.map((a) => a.anuncioId)).toEqual(["9002"]);
    expect(new Set(s.anunciosPorRango.map((a) => a.anuncioId))).toEqual(new Set(["9002"]));
  });

  it("sin anuncios sincronizados se lee [] sin fallar", async () => {
    const clientId = await nuevoCliente();
    const { fuente } = fuenteFalsa([fila("2026-11-25")]);
    await sincronizarMetaAds({ clientId, fuente, baseDeDatos, ahora: AHORA });
    const s = (await leerSnapshotMetaAds({ clientId, baseDeDatos }))!.snapshot;
    expect(s.anunciosPorRango).toEqual([]);
    expect(s.anuncios).toEqual([]);
  });
});

describe("sincronizarMetaAds", () => {
  it("deduplica los rangos pedidos (este_mes = 28d el día 29) y guarda una fila por tipo", async () => {
    const clientId = await nuevoCliente();
    const { fuente, consultas } = fuenteFalsa([], undefined, undefined, {
      alcanceCampanas: { "111": 5 },
    });
    // Ayer = 28 nov: "este_mes" (1-28 nov) coincide con "28d" actual.
    await sincronizarMetaAds({
      clientId,
      fuente,
      baseDeDatos,
      ahora: new Date("2026-11-29T10:00:00Z"),
    });

    const c = consultas[0]!;
    const campanasPedidas = c.rangosAlcanceCampanas ?? [];
    const clave = (r: { desde: string; hasta: string }) => `${r.desde}|${r.hasta}`;
    expect(new Set(c.rangosAlcance.map(clave)).size).toBe(c.rangosAlcance.length);
    expect(c.rangosAlcance.length).toBeLessThan(11);
    expect(c.rangosAlcance.length).toBeLessThanOrEqual(12);
    expect(new Set(campanasPedidas.map(clave)).size).toBe(campanasPedidas.length);
    expect(campanasPedidas.length).toBeLessThan(5);
    expect(campanasPedidas.length).toBeLessThanOrEqual(5);

    const alcances = await alcanceDe(clientId);
    expect(alcances).toHaveLength(11);
    const porTipo = (t: string) => alcances.find((a) => a.tipo === t)!;
    expect(clave(porTipo("este_mes:actual"))).toBe(clave(porTipo("28d:actual")));
    expect(porTipo("este_mes:actual").reach).toBe(porTipo("28d:actual").reach);
    const campanas = await alcanceCampanasDe(clientId);
    expect(campanas).toHaveLength(5);
    expect(campanas.find((a) => a.tipo === "este_mes:actual")?.reach).toBe(5);
  });

  it("primera sincronización: rellena el histórico y guarda las 3 filas de alcance", async () => {
    const clientId = await nuevoCliente();
    const { fuente, consultas } = fuenteFalsa([fila("2026-11-25"), fila("2026-11-26")]);

    const r = await sincronizarMetaAds({ clientId, fuente, baseDeDatos, ahora: AHORA });

    expect(r).toEqual({ desde: "2025-12-01", hasta: "2026-11-26", filas: 2 });
    expect(consultas[0]).toMatchObject({ cuentaId: "1234567890", desde: "2025-12-01" });
    expect(await filasDe(clientId)).toHaveLength(2);

    const alcances = await alcanceDe(clientId);
    expect(alcances.map((a) => a.tipo).sort()).toEqual(TIPOS_ESPERADOS);
    const historico = alcances.find((a) => a.tipo === "historico")!;
    expect(historico).toMatchObject({
      desde: "2025-12-01",
      hasta: "2026-11-26",
      timeZone: "Europe/Madrid",
      currency: "EUR",
    });
    expect(historico.syncedAt.toISOString()).toBe(AHORA.toISOString());
    expect(alcances.find((a) => a.tipo === "28d:actual")).toMatchObject({
      desde: "2026-10-29",
      hasta: "2026-11-25",
    });

    const origen = await fuenteDe(clientId);
    expect(origen.lastSyncedAt?.toISOString()).toBe(AHORA.toISOString());
    expect(origen.lastSyncError).toBeNull();
  });

  it("incremental: solapa 28 días antes de la última sync y reemplaza solo ese rango", async () => {
    const clientId = await nuevoCliente();
    const todas = [fila("2026-10-20", "111", 10), fila("2026-11-25", "111", 10)];
    await sincronizarMetaAds({
      clientId,
      fuente: fuenteFalsa(todas).fuente,
      baseDeDatos,
      ahora: AHORA,
    });

    // 2026-10-29 = AHORA - 28 días: la fila del 20/10 queda fuera del solape y no se toca.
    const nuevas = [
      fila("2026-10-20", "111", 999),
      fila("2026-11-25", "111", 77),
      fila("2026-11-27"),
    ];
    const { fuente, consultas } = fuenteFalsa(nuevas);
    const r = await sincronizarMetaAds({ clientId, fuente, baseDeDatos, ahora: DESPUES });

    expect(r.desde).toBe("2026-10-29");
    expect(consultas[0]).toMatchObject({ desde: "2026-10-29", hasta: "2026-11-27" });
    // El histórico sigue pidiéndose completo para el alcance.
    expect(consultas[0]!.rangosAlcance[0]).toEqual({ desde: "2025-12-01", hasta: "2026-11-27" });
    const filas = await filasDe(clientId);
    expect(filas).toHaveLength(3);
    expect(filas.find((f) => f.date === "2026-10-20")?.spend).toBe(10);
    expect(filas.find((f) => f.date === "2026-11-25")?.spend).toBe(77);
  });

  it("ventana móvil: borra filas anteriores al inicio del histórico", async () => {
    const clientId = await nuevoCliente();
    await baseDeDatos.insert(schema.metaAdsDaily).values({
      clientId,
      date: "2025-01-05",
      campaignId: "111",
      campaignName: "Vieja",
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
    await sincronizarMetaAds({
      clientId,
      fuente: fuenteFalsa([fila("2026-11-25")]).fuente,
      baseDeDatos,
      ahora: AHORA,
    });
    expect((await filasDe(clientId)).map((f) => f.date)).toEqual(["2026-11-25"]);
  });

  it("sin fuente activa: error y nada escrito", async () => {
    const clientId = await nuevoCliente(false);
    await expect(
      sincronizarMetaAds({ clientId, fuente: fuenteFalsa([]).fuente, baseDeDatos, ahora: AHORA }),
    ).rejects.toBeInstanceOf(ErrorMetaAds);
  });

  it("si Meta falla: guarda lastSyncError, no escribe datos y relanza", async () => {
    const clientId = await nuevoCliente();
    const { fuente } = fuenteFalsa(
      new ErrorMetaAds("Se alcanzó el límite de llamadas de la API de Meta.", "limite"),
    );
    await expect(
      sincronizarMetaAds({ clientId, fuente, baseDeDatos, ahora: AHORA }),
    ).rejects.toMatchObject({ tipo: "limite" });
    expect((await fuenteDe(clientId)).lastSyncError).toContain("límite de llamadas");
    expect(await filasDe(clientId)).toHaveLength(0);
    expect(await alcanceDe(clientId)).toHaveLength(0);
  });

  it("error no tipado: mensaje genérico, sin filtrar el original", async () => {
    const clientId = await nuevoCliente();
    await expect(
      sincronizarMetaAds({
        clientId,
        fuente: fuenteFalsa(new Error("SELECT secreto FROM x")).fuente,
        baseDeDatos,
        ahora: AHORA,
      }),
    ).rejects.toBeInstanceOf(ErrorMetaAds);
    expect((await fuenteDe(clientId)).lastSyncError).not.toContain("secreto");
  });

  it("aborta sin escribir si la cuenta cambió durante la sync y no pisa el error de la nueva", async () => {
    const clientId = await nuevoCliente();
    const { fuente } = fuenteFalsa([fila("2026-11-25")], async () => {
      await baseDeDatos
        .update(schema.dataSources)
        .set({ config: { kind: "meta_ads", adAccountId: "999" } })
        .where(eq(schema.dataSources.clientId, clientId));
    });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(
      sincronizarMetaAds({ clientId, fuente, baseDeDatos, ahora: AHORA }),
    ).rejects.toThrowError(/cambió durante la sincronización/);
    errorSpy.mockRestore();
    expect(await filasDe(clientId)).toHaveLength(0);
    expect((await fuenteDe(clientId)).lastSyncError).toBeNull();
  });

  it("omite la sync vieja si otra más reciente ya escribió", async () => {
    const clientId = await nuevoCliente();
    await sincronizarMetaAds({
      clientId,
      fuente: fuenteFalsa([fila("2026-11-26", "111", 5)]).fuente,
      baseDeDatos,
      ahora: DESPUES,
    });
    const r = await sincronizarMetaAds({
      clientId,
      fuente: fuenteFalsa([fila("2026-11-26", "111", 1)]).fuente,
      baseDeDatos,
      ahora: AHORA,
    });
    expect(r.omitida).toBe(true);
    expect((await filasDe(clientId))[0]?.spend).toBe(5);
  });
});

describe("tabla de campañas", () => {
  const campanas: MetaCampana[] = [
    {
      campanaId: "111",
      nombre: "Una",
      estado: "activa",
      presupuesto: { tipo: "diario", importe: 25.5 },
    },
    { campanaId: "222", nombre: "Dos", estado: "en_pausa", presupuesto: { tipo: "conjuntos" } },
  ];
  const campanasDe = (clientId: string) =>
    baseDeDatos
      .select()
      .from(schema.metaAdsCampaigns)
      .where(eq(schema.metaAdsCampaigns.clientId, clientId));

  it("guarda columnas nuevas de daily, campañas (con moneda) y alcance por campaña (actual)", async () => {
    const clientId = await nuevoCliente();
    const { fuente, consultas } = fuenteFalsa([fila("2026-11-25")], undefined, undefined, {
      campanas,
      alcanceCampanas: { "111": 700, "222": 90 },
    });
    await sincronizarMetaAds({ clientId, fuente, baseDeDatos, ahora: AHORA });

    // El actual de cada preset (7d, 28d, 90d, este_mes, mes_pasado), sin repetir.
    expect(consultas[0]!.rangosAlcanceCampanas).toHaveLength(5);
    expect(consultas[0]!.rangosAlcanceCampanas).toContainEqual({
      desde: "2026-10-29",
      hasta: "2026-11-25",
    });
    expect((await filasDe(clientId))[0]).toMatchObject({
      clicks: 30,
      landingPageViews: 15,
      igProfileVisits: 3,
      results: 15,
      resultIndicator: "actions:omni_landing_page_view",
    });
    const guardadas = (await campanasDe(clientId)).sort((a, b) =>
      a.campaignId.localeCompare(b.campaignId),
    );
    expect(guardadas).toMatchObject([
      {
        campaignId: "111",
        status: "activa",
        budgetType: "diario",
        budgetAmount: 25.5,
        currency: "EUR",
      },
      {
        campaignId: "222",
        status: "en_pausa",
        budgetType: "conjuntos",
        budgetAmount: null,
        currency: "EUR",
      },
    ]);
    const todas = await alcanceCampanasDe(clientId);
    const alcances = todas
      .filter((a) => a.tipo === "28d:actual")
      .sort((a, b) => a.campaignId.localeCompare(b.campaignId));
    expect(alcances).toMatchObject([
      {
        campaignId: "111",
        tipo: "28d:actual",
        desde: "2026-10-29",
        hasta: "2026-11-25",
        reach: 700,
      },
      { campaignId: "222", tipo: "28d:actual", reach: 90 },
    ]);
    // Una fila por (campaña, preset): 5 presets x 2 campañas.
    expect(todas).toHaveLength(10);
    expect(new Set(todas.map((a) => a.tipo))).toEqual(
      new Set(["7d", "28d", "90d", "este_mes", "mes_pasado"].map((p) => `${p}:actual`)),
    );
  });

  it("reemplaza las tablas en cada sync (desaparece lo que Meta ya no devuelve)", async () => {
    const clientId = await nuevoCliente();
    await sincronizarMetaAds({
      clientId,
      fuente: fuenteFalsa([], undefined, undefined, {
        campanas,
        alcanceCampanas: { "111": 700, "222": 90 },
      }).fuente,
      baseDeDatos,
      ahora: AHORA,
    });
    await sincronizarMetaAds({
      clientId,
      fuente: fuenteFalsa([], undefined, undefined, {
        campanas: [{ ...campanas[0]!, estado: "archivada" }],
        alcanceCampanas: { "111": 800 },
      }).fuente,
      baseDeDatos,
      ahora: DESPUES,
    });
    expect(await campanasDe(clientId)).toMatchObject([{ campaignId: "111", status: "archivada" }]);
    const guardadas = await alcanceCampanasDe(clientId);
    expect(guardadas).toHaveLength(5);
    expect(guardadas.every((a) => a.campaignId === "111" && a.reach === 800)).toBe(true);
  });

  it("todo o nada: si falla la transacción no cambian las tablas nuevas", async () => {
    const clientId = await nuevoCliente();
    await sincronizarMetaAds({
      clientId,
      fuente: fuenteFalsa([], undefined, undefined, { campanas }).fuente,
      baseDeDatos,
      ahora: AHORA,
    });
    // Moneda inválida para el CHECK de la tabla: el insert de campañas falla tras borrar.
    const mala = fuenteFalsa([], undefined, undefined, {
      campanas: [{ ...campanas[0]!, campanaId: "333" }],
    });
    const original = mala.fuente.obtenerDiario;
    mala.fuente.obtenerDiario = async (c) => ({ ...(await original(c)), moneda: "EURO" });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(
      sincronizarMetaAds({ clientId, fuente: mala.fuente, baseDeDatos, ahora: DESPUES }),
    ).rejects.toBeInstanceOf(ErrorMetaAds);
    errorSpy.mockRestore();
    expect((await campanasDe(clientId)).map((c) => c.campaignId).sort()).toEqual(["111", "222"]);
    expect((await fuenteDe(clientId)).lastSyncedAt?.toISOString()).toBe(AHORA.toISOString());
  });
});

describe("hoy en la zona de la cuenta", () => {
  it("cuenta America/Caracas a las 02:00 UTC: hasta es el día local, no el de UTC", async () => {
    const clientId = await nuevoCliente();
    const { fuente, consultas } = fuenteFalsa([], undefined, "America/Caracas");
    const ahora = new Date("2026-11-28T02:00:00Z");

    const r = await sincronizarMetaAds({ clientId, fuente, baseDeDatos, ahora });

    expect(r.hasta).toBe("2026-11-27");
    expect(consultas[0]!.hasta).toBe("2026-11-27");
    for (const rango of consultas[0]!.rangosAlcance) expect(rango.hasta <= "2026-11-27").toBe(true);
    const alcances = await alcanceDe(clientId);
    expect(alcances.find((a) => a.tipo === "historico")?.hasta).toBe("2026-11-27");
    for (const a of alcances) expect(a.hasta <= "2026-11-27").toBe(true);
  });

  it("zona por delante de UTC: hasta es el día local siguiente", () => {
    expect(hoyEnZona(new Date("2026-11-27T20:00:00Z"), "Pacific/Auckland")).toBe("2026-11-28");
    expect(hoyEnZona(new Date("2026-11-28T02:00:00Z"), "America/Caracas")).toBe("2026-11-27");
  });

  it("zona inválida: cae a UTC", () => {
    expect(hoyEnZona(new Date("2026-11-28T02:00:00Z"), "No/Existe")).toBe("2026-11-28");
  });
});

describe("datosParaLog", () => {
  it("registra code y constraint (también de cause) sin el mensaje", () => {
    const pgError = Object.assign(new Error("duplicate key value (secreto)"), {
      code: "23505",
      constraint: "meta_ads_daily_pkey",
    });
    const envuelto = Object.assign(new Error("Failed query: insert ... params: secreto"), {
      cause: pgError,
    });
    expect(datosParaLog(envuelto)).toEqual({
      name: "Error",
      code: "23505",
      constraint: "meta_ads_daily_pkey",
      message: undefined,
    });
    expect(datosParaLog(pgError)).toMatchObject({
      code: "23505",
      constraint: "meta_ads_daily_pkey",
    });
    expect(JSON.stringify(datosParaLog(envuelto))).not.toContain("secreto");
  });

  it("de un ErrorMetaAds sí incluye el mensaje", () => {
    expect(datosParaLog(new ErrorMetaAds("Hola", "red")).message).toBe("Hola");
  });
});

describe("sin fila histórico (tras la migración 0009)", () => {
  it("la sync entra en modo rellenar (pide toda la ventana) y la lectura es null hasta entonces", async () => {
    const clientId = await nuevoCliente();
    await sincronizarMetaAds({
      clientId,
      fuente: fuenteFalsa([fila("2026-11-25")]).fuente,
      baseDeDatos,
      ahora: AHORA,
    });
    expect(await leerSnapshotMetaAds({ clientId, baseDeDatos })).not.toBeNull();

    // Lo que hace la migración: borrar la fila histórico.
    await baseDeDatos
      .delete(schema.metaAdsAlcance)
      .where(
        and(
          eq(schema.metaAdsAlcance.clientId, clientId),
          eq(schema.metaAdsAlcance.tipo, "historico"),
        ),
      );
    expect(await leerSnapshotMetaAds({ clientId, baseDeDatos })).toBeNull();

    const { fuente, consultas } = fuenteFalsa([fila("2026-11-25")]);
    await sincronizarMetaAds({ clientId, fuente, baseDeDatos, ahora: DESPUES });
    // Sin rellenar sería 2026-10-29 (solape de 28 días).
    expect(consultas[0]!.desde).toBe("2025-12-01");
    expect(await leerSnapshotMetaAds({ clientId, baseDeDatos })).not.toBeNull();
  });
});

const anuncioDia = (fecha: string, id = "9001", gasto = 5): MetaAnuncioDiario => ({
  fecha,
  anuncioId: id,
  anuncio: "Anuncio " + id,
  conjunto: "Conjunto",
  campanaId: "111",
  gasto,
  impresiones: 100,
  alcance: 80,
  clicsEnlace: 4,
  clics: 6,
  compras: 1,
  valorCompras: 20,
  resultados: 1,
  tipoResultado: "actions:purchase",
});
const diarioDe = (clientId: string) =>
  baseDeDatos
    .select()
    .from(schema.metaAdsAnunciosDiario)
    .where(eq(schema.metaAdsAnunciosDiario.clientId, clientId));
const coberturaDe = async (clientId: string) =>
  (
    await baseDeDatos
      .select()
      .from(schema.metaAdsAnunciosDiarioCobertura)
      .where(eq(schema.metaAdsAnunciosDiarioCobertura.clientId, clientId))
  )[0];

describe("rangoDiarioAnuncios", () => {
  const ventana = { desde: "2026-07-29", hasta: "2026-11-25" };
  it("sin cobertura: la ventana entera de 120 días hasta ayer", () => {
    expect(rangoDiarioAnuncios("2026-11-25", null)).toEqual({ ventana, pedido: ventana });
  });
  it("cobertura que no llega al inicio de la ventana: la ventana entera", () => {
    const r = rangoDiarioAnuncios("2026-11-25", { desde: "2026-07-30", hasta: "2026-11-24" });
    expect(r.pedido).toEqual(ventana);
  });
  it("cobertura vieja que acabó antes de la ventana (hueco): la ventana entera", () => {
    const r = rangoDiarioAnuncios("2026-11-25", { desde: "2026-01-01", hasta: "2026-07-01" });
    expect(r.pedido).toEqual(ventana);
  });
  it("cobertura vigente: solo desde el solape de 28 días hasta ayer", () => {
    const r = rangoDiarioAnuncios("2026-11-26", { desde: "2026-07-29", hasta: "2026-11-25" });
    expect(r.ventana).toEqual({ desde: "2026-07-30", hasta: "2026-11-26" });
    expect(r.pedido).toEqual({ desde: "2026-10-29", hasta: "2026-11-26" });
  });
  it("el solape nunca empieza antes de la ventana", () => {
    // Cobertura cuyo fin queda a menos de 28 días del inicio de la ventana.
    const r = rangoDiarioAnuncios("2026-11-25", { desde: "2026-07-01", hasta: "2026-08-05" });
    expect(r.pedido).toEqual({ desde: "2026-07-29", hasta: "2026-11-25" });
  });
  it("cobertura de hoy mismo (misma fecha): pide desde el solape hasta ayer", () => {
    const r = rangoDiarioAnuncios("2026-11-25", { desde: "2026-07-29", hasta: "2026-11-25" });
    expect(r.pedido).toEqual({ desde: "2026-10-29", hasta: "2026-11-25" });
  });
});

describe("diario por anuncio: sync y lectura", () => {
  it("primera sync: pide la ventana de 120 días hasta ayer y guarda filas y cobertura", async () => {
    const clientId = await nuevoCliente();
    const { fuente, consultas } = fuenteFalsa([fila("2026-11-25")], undefined, undefined, {
      anunciosDiario: [anuncioDia("2026-11-20"), anuncioDia("2026-08-01", "9002")],
    });
    await sincronizarMetaAds({ clientId, fuente, baseDeDatos, ahora: AHORA });

    expect(consultas[0]!.rangoAnunciosDiario).toEqual({ desde: "2026-07-29", hasta: "2026-11-25" });
    expect(await diarioDe(clientId)).toHaveLength(2);
    const cobertura = await coberturaDe(clientId);
    expect(cobertura).toMatchObject({ desde: "2026-07-29", hasta: "2026-11-25" });
    expect(cobertura!.syncedAt.toISOString()).toBe(AHORA.toISOString());

    const s = (await leerSnapshotMetaAds({ clientId, baseDeDatos }))!.snapshot;
    expect(s.coberturaAnunciosDiario).toEqual({ desde: "2026-07-29", hasta: "2026-11-25" });
    expect(s.anunciosDiario).toEqual([anuncioDia("2026-08-01", "9002"), anuncioDia("2026-11-20")]);
  });

  it("incremental: pide desde el solape, reemplaza ese tramo, respeta lo anterior y purga lo que sale", async () => {
    const clientId = await nuevoCliente();
    const primera = fuenteFalsa([fila("2026-11-25")], undefined, undefined, {
      anunciosDiario: [
        anuncioDia("2026-07-29", "9001"), // saldrá de la ventana al día siguiente
        anuncioDia("2026-10-01", "9001", 5), // anterior al solape: no se toca
        anuncioDia("2026-11-20", "9001", 5),
      ],
    });
    await sincronizarMetaAds({ clientId, fuente: primera.fuente, baseDeDatos, ahora: AHORA });

    const segunda = fuenteFalsa([fila("2026-11-25")], undefined, undefined, {
      anunciosDiario: [
        anuncioDia("2026-10-01", "9001", 999), // fuera del tramo pedido: la fuente no lo devuelve
        anuncioDia("2026-11-20", "9001", 77), // dentro del solape: se reemplaza
        anuncioDia("2026-11-26", "9002", 3), // nuevo
      ],
    });
    await sincronizarMetaAds({ clientId, fuente: segunda.fuente, baseDeDatos, ahora: DESPUES });

    expect(segunda.consultas[0]!.rangoAnunciosDiario).toEqual({
      desde: "2026-10-29",
      hasta: "2026-11-26",
    });
    const filas = await diarioDe(clientId);
    expect(filas.map((f) => f.date).sort()).toEqual(["2026-10-01", "2026-11-20", "2026-11-26"]);
    expect(filas.find((f) => f.date === "2026-10-01")?.spend).toBe(5);
    expect(filas.find((f) => f.date === "2026-11-20")?.spend).toBe(77);
    expect(await coberturaDe(clientId)).toMatchObject({ desde: "2026-07-30", hasta: "2026-11-26" });
  });

  it("cobertura que no llega al inicio de la ventana: pide la ventana entera", async () => {
    const clientId = await nuevoCliente();
    await baseDeDatos.insert(schema.metaAdsAnunciosDiarioCobertura).values({
      clientId,
      desde: "2026-09-01",
      hasta: "2026-11-25",
      syncedAt: new Date("2026-11-20T00:00:00Z"),
    });
    const { fuente, consultas } = fuenteFalsa([fila("2026-11-25")], undefined, undefined, {
      anunciosDiario: [anuncioDia("2026-08-15")],
    });
    await sincronizarMetaAds({ clientId, fuente, baseDeDatos, ahora: AHORA });
    expect(consultas[0]!.rangoAnunciosDiario).toEqual({ desde: "2026-07-29", hasta: "2026-11-25" });
    expect(await diarioDe(clientId)).toHaveLength(1);
  });

  it("si la fuente no devuelve la cobertura pedida, no se guarda nada (todo o nada)", async () => {
    const clientId = await nuevoCliente();
    const { fuente } = fuenteFalsa([fila("2026-11-25")]);
    const original = fuente.obtenerDiario;
    fuente.obtenerDiario = async (c) => ({
      ...(await original(c)),
      coberturaAnunciosDiario: null,
    });
    await expect(
      sincronizarMetaAds({ clientId, fuente, baseDeDatos, ahora: AHORA }),
    ).rejects.toBeInstanceOf(ErrorMetaAds);
    expect(await coberturaDe(clientId)).toBeUndefined();
    expect(await filasDe(clientId)).toHaveLength(0);
  });

  it("una sync omitida (otra más reciente ya escribió) no toca el diario ni la cobertura", async () => {
    const clientId = await nuevoCliente();
    await sincronizarMetaAds({
      clientId,
      fuente: fuenteFalsa([fila("2026-11-25")], undefined, undefined, {
        anunciosDiario: [anuncioDia("2026-11-20")],
      }).fuente,
      baseDeDatos,
      ahora: DESPUES,
    });
    const vieja = fuenteFalsa([fila("2026-11-25")], undefined, undefined, {
      anunciosDiario: [anuncioDia("2026-11-20", "9001", 999)],
    });
    const r = await sincronizarMetaAds({
      clientId,
      fuente: vieja.fuente,
      baseDeDatos,
      ahora: AHORA,
    });
    expect(r.omitida).toBe(true);
    expect((await diarioDe(clientId))[0]?.spend).toBe(5);
    expect(await coberturaDe(clientId)).toMatchObject({ hasta: "2026-11-26" });
  });

  it("lectura sin cobertura: [] y null, y el snapshot cumple el contrato", async () => {
    const clientId = await nuevoCliente();
    await sincronizarMetaAds({
      clientId,
      fuente: fuenteFalsa([fila("2026-11-25")]).fuente,
      baseDeDatos,
      ahora: AHORA,
    });
    // Simula un cliente sincronizado antes de la migración.
    await baseDeDatos
      .delete(schema.metaAdsAnunciosDiarioCobertura)
      .where(eq(schema.metaAdsAnunciosDiarioCobertura.clientId, clientId));
    const s = (await leerSnapshotMetaAds({ clientId, baseDeDatos }))!.snapshot;
    expect(s.anunciosDiario).toEqual([]);
    expect(s.coberturaAnunciosDiario).toBeNull();
    expect(MetaAdsSnapshot.safeParse(s).success).toBe(true);
  });

  it("lectura: no devuelve filas fuera de la cobertura", async () => {
    const clientId = await nuevoCliente();
    await sincronizarMetaAds({
      clientId,
      fuente: fuenteFalsa([fila("2026-11-25")]).fuente,
      baseDeDatos,
      ahora: AHORA,
    });
    await baseDeDatos.insert(schema.metaAdsAnunciosDiario).values({
      clientId,
      date: "2026-01-01",
      adId: "9001",
      adName: "Huérfana",
      adsetName: "C",
      campaignId: "111",
      spend: 1,
      impressions: 1,
      reach: 1,
      linkClicks: 0,
      clicks: 0,
      purchases: 0,
      purchaseValue: 0,
      results: 0,
      resultIndicator: "",
      syncedAt: AHORA,
    });
    const s = (await leerSnapshotMetaAds({ clientId, baseDeDatos }))!.snapshot;
    expect(s.anunciosDiario).toEqual([]);
  });
});
