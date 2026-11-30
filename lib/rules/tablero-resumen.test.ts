import { describe, expect, it } from "vitest";
import {
  PresetPeriodo,
  type Ga4FilaDiaria,
  type Ga4Snapshot,
  type GscSnapshot,
  type MetaAdsFilaDiaria,
  type MetaAdsSnapshot,
  type TableroCliente,
} from "@/lib/contracts";
import { calcularPeriodoPreset } from "./periodos";
import { construirTablero, type EntradaTablero } from "./tablero";

// 2026-05-15: 7d = 05-08..05-14 · 28d = 04-17..05-14 · 90d = 02-14..05-14
// este_mes = 05-01..05-14 · mes_pasado = 04-01..04-30.
const AHORA = new Date("2026-05-15T12:00:00Z");
const OBTENIDO = "2026-05-15T11:00:00.000Z";
const ACT = { gsc: OBTENIDO, ga4: OBTENIDO, trends: null, geo: null, metaAds: OBTENIDO };
const SIN_ACT = { gsc: null, ga4: null, trends: null, geo: null, metaAds: null };

function entrada(
  snapshots: EntradaTablero["snapshots"],
  extra: Partial<EntradaTablero> = {},
): EntradaTablero {
  return {
    cliente: { nombre: "C", slug: "c" },
    ahora: AHORA,
    snapshots,
    actualizacion: ACT,
    esDemo: false,
    ...extra,
  };
}

function kpi(t: TableroCliente, grupo: string, clave: string) {
  const k = t.resumen!.grupos.find((g) => g.clave === grupo)!.kpis.find((x) => x.clave === clave);
  if (!k) throw new Error(`falta ${grupo}.${clave}`);
  return k;
}

const metaFila = (p: Partial<MetaAdsFilaDiaria>): MetaAdsFilaDiaria => ({
  fecha: "2026-05-10",
  campanaId: "1",
  campana: "A",
  objetivo: "OUTCOME_SALES",
  gasto: 100,
  impresiones: 1000,
  alcance: 800,
  clicsEnlace: 20,
  compras: 2,
  valorCompras: 300,
  leads: 0,
  clics: 30,
  visitasPaginaDestino: 0,
  visitasPerfilInstagram: 0,
  resultados: 0,
  tipoResultado: "",
  ...p,
});

function metaSnap(
  filas: MetaAdsFilaDiaria[],
  extra: Partial<MetaAdsSnapshot> = {},
): MetaAdsSnapshot {
  return {
    cuentaId: "act_1",
    moneda: "USD",
    zonaHoraria: "America/Caracas",
    desde: "2025-01-01",
    hasta: "2026-05-14",
    filas,
    alcancePorRango: [],
    campanas: [],
    alcancePorCampana: [],
    obtenidoEn: OBTENIDO,
    ...extra,
  };
}

const ga4Fila = (p: Partial<Ga4FilaDiaria>): Ga4FilaDiaria => ({
  fecha: "2026-05-10",
  canal: "Organic Search",
  campana: "(organic)",
  sesiones: 10,
  usuariosActivos: 8,
  usuariosNuevos: 4,
  sesionesConInteraccion: 6,
  eventosClave: 1,
  transacciones: 0,
  vistasProducto: 0,
  agregadosCarrito: 0,
  agregadosFavoritos: 0,
  iniciosCheckout: 0,
  ingresos: 0,
  tiempoInteraccionSeg: 100,
  ...p,
});

function ga4Snap(filas: Ga4FilaDiaria[], extra: Partial<Ga4Snapshot> = {}): Ga4Snapshot {
  return {
    propiedadId: "properties/1",
    moneda: "EUR",
    zonaHoraria: "Europe/Madrid",
    desde: "2025-01-01",
    hasta: "2026-05-14",
    filas,
    paginas: [],
    usuariosActivosTotales: 100,
    obtenidoEn: OBTENIDO,
    ...extra,
  } as Ga4Snapshot;
}

const gscSnap = (totales: GscSnapshot["totalesDiarios"]): GscSnapshot => ({
  sitio: "sc-domain:e.com",
  desde: "2025-01-01",
  hasta: "2026-05-14",
  totalesDiarios: totales,
  filas: [],
  obtenidoEn: OBTENIDO,
});

describe("construirTablero: preset", () => {
  it("por defecto usa 28d", () => {
    const t = construirTablero(entrada({}, { actualizacion: SIN_ACT }));
    expect(t.periodo).toEqual(calcularPeriodoPreset(AHORA, "28d"));
    expect(t.periodo.preset).toBe("28d");
  });

  it.each(PresetPeriodo.options)(
    "%s: el periodo es el del preset y las secciones usan ese rango",
    (preset) => {
      const p = calcularPeriodoPreset(AHORA, preset);
      const t = construirTablero(
        entrada(
          {
            metaAds: metaSnap([
              metaFila({ fecha: p.desde, gasto: 10 }),
              metaFila({ fecha: p.hasta, gasto: 5 }),
              metaFila({ fecha: p.anteriorHasta, gasto: 7 }),
              metaFila({ fecha: "2026-05-15", gasto: 1000 }), // fuera: hoy
            ]),
            ga4: ga4Snap([
              ga4Fila({ fecha: p.desde, sesiones: 4 }),
              ga4Fila({ fecha: p.hasta, sesiones: 6 }),
              ga4Fila({ fecha: p.anteriorDesde, sesiones: 3 }),
            ]),
            gsc: gscSnap([
              { fecha: p.desde, clics: 2, impresiones: 20, posicion: 3 },
              { fecha: p.hasta, clics: 3, impresiones: 30, posicion: 3 },
              { fecha: p.anteriorHasta, clics: 1, impresiones: 10, posicion: 3 },
            ]),
          },
          { preset },
        ),
      );
      expect(t.periodo).toEqual(p);
      expect(t.anuncios!.kpis.gasto).toMatchObject({ valor: 15, anterior: 7 });
      expect(t.trafico!.kpis.sesiones).toMatchObject({ valor: 10, anterior: 3 });
      expect(t.seo!.kpis.clics).toMatchObject({ valor: 5, anterior: 1 });
      expect(kpi(t, "anuncios", "impresiones")).toMatchObject({ valor: 2000, anterior: 1000 });
      expect(kpi(t, "trafico", "sesiones")).toMatchObject({ valor: 10, anterior: 3 });
      expect(kpi(t, "seo", "clicsOrganicos")).toMatchObject({ valor: 5, anterior: 1 });
    },
  );
});

describe("Resumen: grupos", () => {
  it("siempre cuatro grupos en orden anuncios, trafico, ecommerce, seo con sus títulos", () => {
    const t = construirTablero(entrada({}, { actualizacion: SIN_ACT }));
    expect(t.resumen!.grupos.map((g) => [g.clave, g.titulo, g.conectado, g.moneda])).toEqual([
      ["anuncios", "Anuncios (Meta Ads)", false, null],
      ["trafico", "Tráfico web (GA4)", false, null],
      ["ecommerce", "Ecommerce (GA4)", false, null],
      ["seo", "Posicionamiento en Google", false, null],
    ]);
  });

  it("claves de KPI por grupo, también sin conectar", () => {
    const claves = (t: TableroCliente) => t.resumen!.grupos.map((g) => g.kpis.map((k) => k.clave));
    const esperado = [
      ["alcance", "impresiones", "clicsEnlace"],
      ["usuarios", "sesiones", "usuariosNuevos", "usuariosOrganicos", "sesionesOrganicas"],
      [
        "vistasProducto",
        "agregadosCarrito",
        "agregadosFavoritos",
        "iniciosCheckout",
        "compras",
        "ingresos",
        "tasaConversion",
      ],
      ["clicsOrganicos", "impresiones", "ctr", "posicionMedia"],
    ];
    expect(claves(construirTablero(entrada({}, { actualizacion: SIN_ACT })))).toEqual(esperado);
    const conectado = construirTablero(
      entrada({
        metaAds: metaSnap([metaFila({})]),
        ga4: ga4Snap([ga4Fila({})]),
        gsc: gscSnap([{ fecha: "2026-05-10", clics: 1, impresiones: 10, posicion: 4 }]),
      }),
    );
    expect(claves(conectado)).toEqual(esperado);
    expect(conectado.resumen!.grupos.map((g) => [g.conectado, g.moneda])).toEqual([
      [true, "USD"],
      [true, "EUR"],
      [true, "EUR"],
      [true, null],
    ]);
  });

  it("solo una fuente conectada: las demás quedan conectado=false con KPIs vacíos", () => {
    const t = construirTablero(entrada({ ga4: ga4Snap([ga4Fila({})]) }));
    const [an, tr, eco, seo] = t.resumen!.grupos;
    expect(an!.conectado).toBe(false);
    expect(tr!.conectado).toBe(true);
    expect(eco!.conectado).toBe(true);
    expect(seo!.conectado).toBe(false);
    for (const k of [...an!.kpis, ...seo!.kpis]) {
      expect(k).toMatchObject({ valor: 0, anterior: null, variacion: null });
    }
  });

  it("tráfico y SEO: valores, orgánicos y mejorSiBaja de la posición", () => {
    const t = construirTablero(
      entrada({
        ga4: ga4Snap([
          ga4Fila({ sesiones: 10, usuariosActivos: 7 }),
          ga4Fila({ canal: "Direct", campana: "(direct)", sesiones: 5, eventosClave: 2 }),
        ]),
        gsc: gscSnap([{ fecha: "2026-05-10", clics: 1, impresiones: 10, posicion: 4 }]),
      }),
    );
    expect(kpi(t, "trafico", "sesiones").valor).toBe(15);
    expect(kpi(t, "trafico", "sesionesOrganicas").valor).toBe(10);
    expect(kpi(t, "trafico", "usuariosNuevos").valor).toBe(8);
    expect(kpi(t, "seo", "posicionMedia")).toMatchObject({ valor: 4, mejorSiBaja: true });
  });

  it("trafico ya no lleva conversiones (eventos clave mezclan anuncios)", () => {
    const t = construirTablero(entrada({ ga4: ga4Snap([ga4Fila({ eventosClave: 9 })]) }));
    const claves = t.resumen!.grupos.find((g) => g.clave === "trafico")!.kpis.map((k) => k.clave);
    expect(claves).not.toContain("conversiones");
  });

  it("ecommerce conectado: embudo, compras, ingresos y tasa; un 0 se queda en 0", () => {
    const t = construirTablero(
      entrada(
        {
          ga4: ga4Snap([
            ga4Fila({
              sesiones: 100,
              vistasProducto: 50,
              agregadosCarrito: 20,
              iniciosCheckout: 10,
              transacciones: 5,
              ingresos: 250,
            }),
            ga4Fila({ fecha: "2026-05-03", sesiones: 100, transacciones: 2 }),
          ]),
        },
        { preset: "7d" },
      ),
    );
    const eco = t.resumen!.grupos.find((g) => g.clave === "ecommerce")!;
    expect(eco).toMatchObject({ conectado: true, moneda: "EUR" });
    expect(kpi(t, "ecommerce", "vistasProducto")).toMatchObject({ valor: 50, formato: "entero" });
    expect(kpi(t, "ecommerce", "agregadosCarrito").valor).toBe(20);
    expect(kpi(t, "ecommerce", "iniciosCheckout").valor).toBe(10);
    expect(kpi(t, "ecommerce", "compras")).toMatchObject({ valor: 5, anterior: 2 });
    expect(kpi(t, "ecommerce", "ingresos").valor).toBe(250);
    expect(kpi(t, "ecommerce", "tasaConversion")).toMatchObject({
      valor: 0.05,
      anterior: 0.02,
      formato: "porcentaje",
    });
    const fav = kpi(t, "ecommerce", "agregadosFavoritos");
    expect(fav.valor).toBe(0);
    expect(fav.sinDato).toBeFalsy();
  });

  it("tasa de conversión: sin sesiones es sinDato, no 0", () => {
    const t = construirTablero(entrada({ ga4: ga4Snap([ga4Fila({ sesiones: 0 })]) }));
    expect(kpi(t, "ecommerce", "tasaConversion")).toMatchObject({ sinDato: true, variacion: null });
    expect(t.trafico!.kpis.tasaConversion).toMatchObject({ sinDato: true });
  });

  it("sin datos en el periodo actual: sinDato y sin variación (aunque haya anterior)", () => {
    const t = construirTablero(
      entrada(
        {
          metaAds: metaSnap([metaFila({ fecha: "2026-05-03" })]),
          ga4: ga4Snap([ga4Fila({ fecha: "2026-05-03" })]),
          gsc: gscSnap([{ fecha: "2026-05-03", clics: 9, impresiones: 90, posicion: 4 }]),
        },
        { preset: "7d" },
      ),
    );
    for (const g of t.resumen!.grupos) {
      expect(g.conectado).toBe(true);
      for (const k of g.kpis) {
        expect(k).toMatchObject({ sinDato: true, variacion: null, anterior: null });
      }
    }
  });
});

describe("Resumen: grupo de anuncios (Meta Ads)", () => {
  it("alcance exacto del periodo se respeta", () => {
    const p = calcularPeriodoPreset(AHORA, "28d");
    const t = construirTablero(
      entrada({
        metaAds: metaSnap([metaFila({})], {
          alcancePorRango: [{ desde: p.desde, hasta: p.hasta, alcance: 777 }],
        }),
      }),
    );
    expect(kpi(t, "anuncios", "alcance").valor).toBe(777);
    expect(kpi(t, "anuncios", "impresiones").valor).toBe(1000);
    expect(kpi(t, "anuncios", "clicsEnlace").valor).toBe(20);
  });

  it("sin periodo anterior: variación null en las tres métricas", () => {
    const t = construirTablero(entrada({ metaAds: metaSnap([metaFila({})]) }));
    for (const clave of ["alcance", "impresiones", "clicsEnlace"] as const) {
      expect(kpi(t, "anuncios", clave)).toMatchObject({ anterior: null, variacion: null });
    }
  });

  it("con periodo anterior: calcula variación de impresiones y clics en el enlace", () => {
    const t = construirTablero(
      entrada(
        {
          metaAds: metaSnap([
            metaFila({ fecha: "2026-05-10", impresiones: 1000, clicsEnlace: 20 }),
            // periodo anterior 7d: 05-01..05-07
            metaFila({ fecha: "2026-05-03", impresiones: 500, clicsEnlace: 10 }),
          ]),
        },
        { preset: "7d" },
      ),
    );
    expect(kpi(t, "anuncios", "impresiones")).toMatchObject({ valor: 1000, anterior: 500 });
    expect(kpi(t, "anuncios", "clicsEnlace")).toMatchObject({ valor: 20, anterior: 10 });
  });
});

describe("Tráfico: páginas solo del rango pedido", () => {
  const paginas = [
    { ruta: "/a", titulo: "A", vistas: 10, usuariosActivos: 5, tiempoInteraccionSeg: 50 },
  ];

  it("rangoPaginas == periodo actual: las muestra", () => {
    const p = calcularPeriodoPreset(AHORA, "28d");
    const t = construirTablero(
      entrada({
        ga4: ga4Snap([ga4Fila({})], { paginas, rangoPaginas: { desde: p.desde, hasta: p.hasta } }),
      }),
    );
    expect(t.trafico!.paginas.map((x) => x.ruta)).toEqual(["/a"]);
  });

  it.each(["7d", "90d", "este_mes", "mes_pasado"] as const)(
    "rangoPaginas de 28d con el preset %s: lista vacía",
    (preset) => {
      const p28 = calcularPeriodoPreset(AHORA, "28d");
      const t = construirTablero(
        entrada(
          {
            ga4: ga4Snap([ga4Fila({})], {
              paginas,
              rangoPaginas: { desde: p28.desde, hasta: p28.hasta },
            }),
          },
          { preset },
        ),
      );
      expect(t.trafico!.paginas).toEqual([]);
    },
  );

  it("sin rangoPaginas (fuente demo): se usan las del snapshot", () => {
    const t = construirTablero(entrada({ ga4: ga4Snap([ga4Fila({})], { paginas }) }));
    expect(t.trafico!.paginas).toHaveLength(1);
  });
});
