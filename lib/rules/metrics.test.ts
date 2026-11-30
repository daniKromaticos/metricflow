import { describe, expect, it } from "vitest";
import {
  Metrics,
  RuleResult,
  type GeoSnapshot,
  type Kpi,
  type TableroCliente,
} from "@/lib/contracts";
import { crearFuenteDemo } from "@/lib/sources/demo";
import { evaluate } from "./evaluate";
import { crearKpi } from "./kpi";
import { calcularMetricas } from "./metrics";
import { calcularPeriodo, sumarDias, ultimosMeses } from "./periodos";
import { construirTablero } from "./tablero";

const AHORA = new Date("2026-11-26T12:00:00Z");
const NULOS = { gsc: null, ga4: null, trends: null, geo: null };

const k = (
  valor: number,
  anterior: number | null,
  formato: Kpi["formato"] = "entero",
  mejorSiBaja = false,
) => crearKpi("x", valor, anterior, formato, mejorSiBaja);
const sinDato = (): Kpi => ({ ...k(0, null, "moneda", true), sinDato: true });

/** Tablero sin fuentes sobre el que cada test añade las secciones que necesita. */
function base(extra: Record<string, unknown> = {}): TableroCliente {
  const vacio = construirTablero({
    cliente: { nombre: "C", slug: "c" },
    ahora: AHORA,
    snapshots: {},
    actualizacion: NULOS,
    esDemo: false,
  });
  return {
    ...vacio,
    seo: null,
    trafico: null,
    geo: null,
    anuncios: null,
    ...extra,
  } as TableroCliente;
}

const seo = {
  kpis: {
    clics: k(900, 1000),
    impresiones: k(20000, 18000),
    ctr: k(0.045, 0.0556, "porcentaje"),
    posicionMedia: k(8, 6, "posicion", true),
  },
};

function trafico(sesiones: Kpi, organicas: Kpi, conversiones: Kpi) {
  return {
    moneda: "EUR",
    kpis: {
      usuarios: k(800, 900),
      usuariosNuevos: k(300, 300),
      sesiones,
      sesionesOrganicas: organicas,
      tiempoInteraccionMedio: k(95, 100, "duracion"),
      conversiones,
      ingresos: k(1200, 1000, "moneda"),
    },
  };
}

function anuncios(over: Partial<Record<string, Kpi>> = {}) {
  return {
    moneda: "USD",
    kpis: {
      gasto: k(500, 400, "moneda"),
      impresiones: k(30000, 20000),
      alcance: k(10000, 10000),
      clicsEnlace: k(600, 500),
      ctr: k(0.02, 0.025, "porcentaje"),
      cpc: k(0.8, 0.8, "moneda", true),
      cpm: k(16.6, 20, "moneda", true),
      compras: k(20, 25, "decimal"),
      valorCompras: k(1500, 2000, "moneda"),
      roas: k(3, 5, "decimal"),
      costePorCompra: k(25, 16, "moneda", true),
      ...over,
    },
  };
}

describe("calcularMetricas: secciones", () => {
  it("sin ninguna sección: sin fuentes ni métricas, y valida contra el contrato", () => {
    const m = calcularMetricas(base());
    expect(m.fuentes).toEqual([]);
    expect(m.metricas).toEqual({});
    expect(m.monedas).toEqual({ ga4: null, metaAds: null });
    expect(m.cliente.slug).toBe("c");
    expect(Metrics.safeParse(m).success).toBe(true);
  });

  it("anuncios ausente (undefined) equivale a null", () => {
    const t = base();
    delete (t as { anuncios?: unknown }).anuncios;
    expect(calcularMetricas(t).fuentes).toEqual([]);
  });

  it("una sección null no aporta claves; las demás sí", () => {
    const m = calcularMetricas(base({ seo }));
    expect(m.fuentes).toEqual(["gsc"]);
    expect(Object.keys(m.metricas).sort()).toEqual([
      "gsc.clics",
      "gsc.ctr",
      "gsc.impresiones",
      "gsc.posicion",
    ]);
  });

  it("copia valor, anterior, variación y diferencia; respeta mejorSiBaja", () => {
    const m = calcularMetricas(base({ seo }));
    expect(m.metricas["gsc.clics"]).toEqual({
      fuente: "gsc",
      formato: "entero",
      mejorSiBaja: false,
      valor: 900,
      anterior: 1000,
      variacion: -0.1,
      diferencia: -100,
    });
    const pos = m.metricas["gsc.posicion"]!;
    expect(pos.mejorSiBaja).toBe(true);
    expect(pos.formato).toBe("posicion");
    expect(pos.diferencia).toBe(2);
  });

  it("GA4: mapea KPI y calcula derivadas actual y anterior", () => {
    const m = calcularMetricas(base({ trafico: trafico(k(1000, 800), k(400, 500), k(50, 60)) }));
    expect(m.fuentes).toEqual(["ga4"]);
    expect(m.monedas.ga4).toBe("EUR");
    const tasa = m.metricas["ga4.tasaConversion"]!;
    expect(tasa.valor).toBeCloseTo(0.05);
    expect(tasa.anterior).toBeCloseTo(0.075);
    expect(tasa.variacion).toBeCloseTo(-1 / 3);
    expect(tasa.diferencia).toBeCloseTo(-0.025);
    expect(tasa.formato).toBe("porcentaje");
    const org = m.metricas["ga4.proporcionOrganica"]!;
    expect(org.valor).toBeCloseTo(0.4);
    expect(org.anterior).toBeCloseTo(0.625);
  });

  it("derivada con divisor 0 (sesiones 0) o anterior null → null, sin NaN/Infinity", () => {
    const m = calcularMetricas(base({ trafico: trafico(k(0, 0), k(0, 0), k(0, 0)) }));
    const tasa = m.metricas["ga4.tasaConversion"]!;
    expect(tasa).toMatchObject({ valor: null, anterior: null, variacion: null, diferencia: null });
    const m2 = calcularMetricas(base({ trafico: trafico(k(100, null), k(40, null), k(5, null)) }));
    const t2 = m2.metricas["ga4.tasaConversion"]!;
    expect(t2.valor).toBeCloseTo(0.05);
    expect(t2).toMatchObject({ anterior: null, variacion: null, diferencia: null });
  });

  it("derivada con anterior 0 en el divisor: valor sí, anterior null", () => {
    const m = calcularMetricas(base({ trafico: trafico(k(100, 0), k(40, 0), k(5, 0)) }));
    const t = m.metricas["ga4.tasaConversion"]!;
    expect(t.valor).toBeCloseTo(0.05);
    expect(t.anterior).toBeNull();
  });

  it("variación null cuando el anterior es 0 (valor y diferencia sí)", () => {
    const m = calcularMetricas(base({ trafico: trafico(k(100, 0), k(40, 10), k(5, 1)) }));
    expect(m.metricas["ga4.sesiones"]).toMatchObject({
      valor: 100,
      anterior: 0,
      variacion: null,
      diferencia: 100,
    });
  });

  it("Meta Ads: moneda, frecuencia derivada y mapeo", () => {
    const m = calcularMetricas(base({ anuncios: anuncios() }));
    expect(m.fuentes).toEqual(["metaAds"]);
    expect(m.monedas.metaAds).toBe("USD");
    const f = m.metricas["metaAds.frecuencia"]!;
    expect(f.valor).toBeCloseTo(3);
    expect(f.anterior).toBeCloseTo(2);
    expect(m.metricas["metaAds.costePorCompra"]!.mejorSiBaja).toBe(true);
    expect(m.metricas["metaAds.cpm"]!.mejorSiBaja).toBe(true);
    expect(m.metricas["metaAds.cpm" as const]).toBeDefined();
    expect(Object.keys(m.metricas)).not.toContain("metaAds.cpc");
  });

  it("KPI sinDato → todo null (no el 0 marcador)", () => {
    const m = calcularMetricas(
      base({ anuncios: anuncios({ costePorCompra: sinDato(), roas: sinDato() }) }),
    );
    expect(m.metricas["metaAds.costePorCompra"]).toMatchObject({
      valor: null,
      anterior: null,
      variacion: null,
      diferencia: null,
      mejorSiBaja: true,
    });
    expect(m.metricas["metaAds.roas"]!.valor).toBeNull();
  });

  it("frecuencia con alcance 0 → null", () => {
    const m = calcularMetricas(base({ anuncios: anuncios({ alcance: k(0, 0) }) }));
    expect(m.metricas["metaAds.frecuencia"]).toMatchObject({ valor: null, anterior: null });
  });

  describe("GEO: visibilidad desde el snapshot geo", () => {
    // AHORA 2026-11-26, 28d → actual 10-29..11-25, anterior 10-01..10-28.
    const ob = (fecha: string, mencionada: boolean, marca = "BECO") => ({
      fecha,
      motor: "chatgpt" as const,
      consulta: "q",
      marca,
      mencionada,
      citadaComoFuente: false,
      urlsCitadas: [],
    });
    const snapGeo = (observaciones: ReturnType<typeof ob>[]): GeoSnapshot => ({
      marcaCliente: "BECO",
      competidores: ["Rival"],
      desde: "2026-01-01",
      hasta: "2026-11-25",
      observaciones,
      obtenidoEn: "2026-11-26T11:00:00.000Z",
    });
    const geo = { kpis: { cuotaDeVoz: k(0.2, 0.25, "porcentaje") } };

    it("visibilidad = menciones / observaciones del cliente, actual y anterior", () => {
      const snap = snapGeo([
        ob("2026-11-10", true),
        ob("2026-11-11", true),
        ob("2026-11-12", true),
        ob("2026-11-13", false),
        ob("2026-11-13", true, "Rival"), // no cuenta: es de otra marca
        ob("2026-10-10", true),
        ob("2026-10-11", false),
      ]);
      const m = calcularMetricas(base({ geo }), { geo: snap });
      expect(m.fuentes).toEqual(["geo"]);
      expect(m.metricas["geo.visibilidad"]).toMatchObject({ valor: 0.75, anterior: 0.5 });
      expect(m.metricas["geo.visibilidad"]!.diferencia).toBeCloseTo(0.25);
      expect(m.metricas["geo.cuotaDeVoz"]!.valor).toBe(0.2);
    });

    it("sin snapshot geo no hay visibilidad (no se inventa); la cuota de voz sí", () => {
      const m = calcularMetricas(base({ geo }));
      expect(m.metricas["geo.visibilidad"]).toBeUndefined();
      expect(m.metricas["geo.cuotaDeVoz"]).toBeDefined();
    });

    it("periodo actual sin observaciones del cliente: valor null; anterior sin datos: null", () => {
      const vacio = calcularMetricas(base({ geo }), { geo: snapGeo([ob("2026-10-10", true)]) });
      expect(vacio.metricas["geo.visibilidad"]).toMatchObject({ valor: null, anterior: null });
      const sinPrev = calcularMetricas(base({ geo }), { geo: snapGeo([ob("2026-11-10", false)]) });
      expect(sinPrev.metricas["geo.visibilidad"]).toMatchObject({
        valor: 0,
        anterior: null,
        variacion: null,
      });
    });

    it("tablero sin sección geo: no hay métricas geo aunque se pase el snapshot", () => {
      const m = calcularMetricas(base(), { geo: snapGeo([ob("2026-11-10", true)]) });
      expect(m.fuentes).toEqual([]);
      expect(m.metricas["geo.visibilidad"]).toBeUndefined();
    });
  });

  it("nunca produce NaN ni Infinity", () => {
    const m = calcularMetricas(
      base({
        seo,
        trafico: trafico(k(0, 0), k(0, 0), k(0, 0)),
        anuncios: anuncios({ alcance: k(0, 0), impresiones: k(0, 0) }),
      }),
    );
    for (const v of Object.values(m.metricas)) {
      for (const n of [v!.valor, v!.anterior, v!.variacion, v!.diferencia]) {
        expect(n === null || Number.isFinite(n)).toBe(true);
      }
    }
  });
});

describe("integración: demo → tablero → métricas → reglas", () => {
  it("produce Metrics y RuleResult válidos con la fuente demo", async () => {
    const fuente = crearFuenteDemo("beco", { ahora: () => AHORA });
    const periodo = calcularPeriodo(AHORA);
    const inicioSeries = `${ultimosMeses(AHORA, 12)[0]}-01`;
    const rango = {
      desde: inicioSeries < periodo.anteriorDesde ? inicioSeries : periodo.anteriorDesde,
      hasta: periodo.hasta,
    };
    const [ga4, gsc, trends, geo] = await Promise.all([
      fuente.obtenerGa4Diario({ propiedadId: "1", ...rango }),
      fuente.obtenerGsc(rango),
      fuente.obtenerTrends({ desde: sumarDias(rango.hasta, -364), hasta: rango.hasta }),
      fuente.obtenerGeo(rango),
    ]);
    const tablero = construirTablero({
      cliente: { nombre: "Demo", slug: "beco-demo" },
      ahora: AHORA,
      snapshots: { ga4, gsc, trends, geo },
      actualizacion: {
        ga4: ga4.obtenidoEn,
        gsc: gsc.obtenidoEn,
        trends: trends.obtenidoEn,
        geo: geo.obtenidoEn,
      },
      esDemo: true,
    });

    const metrics = calcularMetricas(tablero, { geo });
    expect(Metrics.safeParse(metrics).success).toBe(true);
    expect(metrics.fuentes).toEqual(["gsc", "ga4", "geo"]);
    // Las cifras coinciden con las del tablero.
    expect(metrics.metricas["gsc.clics"]!.valor).toBe(tablero.seo!.kpis.clics.valor);
    expect(metrics.metricas["ga4.sesiones"]!.valor).toBe(tablero.trafico!.kpis.sesiones.valor);
    expect(metrics.metricas["geo.visibilidad"]!.valor).toBeGreaterThanOrEqual(0);
    expect(metrics.metricas["geo.visibilidad"]!.valor).toBeLessThanOrEqual(1);

    const resultados = evaluate(metrics);
    expect(resultados.length).toBeGreaterThan(0);
    for (const r of resultados) expect(RuleResult.safeParse(r).success).toBe(true);
    // Sin Meta Ads conectado, sus reglas quedan sin-datos.
    expect(
      resultados.filter((r) => r.fuente === "metaAds").every((r) => r.estado === "sin-datos"),
    ).toBe(true);
    // Determinismo extremo a extremo.
    expect(JSON.stringify(evaluate(calcularMetricas(tablero, { geo })))).toBe(
      JSON.stringify(resultados),
    );
  }, 30_000);
});
