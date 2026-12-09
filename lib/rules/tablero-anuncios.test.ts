import { describe, expect, it } from "vitest";
import { SeccionAnuncios, type MetaAdsFilaDiaria, type MetaAdsSnapshot } from "@/lib/contracts";
import { calcularPeriodo, ultimosMeses } from "./periodos";
import { alcanceEnRango, construirAnuncios } from "./tablero-anuncios";

// ahora = 2026-05-15, 7 días: actual 05-08..05-14, anterior 05-01..05-07.
const AHORA = new Date("2026-05-15T12:00:00Z");
const PERIODO = calcularPeriodo(AHORA, 7);
const MESES = ultimosMeses(AHORA, 12);

function fila(p: Partial<MetaAdsFilaDiaria> = {}): MetaAdsFilaDiaria {
  return {
    fecha: "2026-05-10",
    campanaId: "1",
    campana: "Camp A",
    objetivo: "OUTCOME_SALES",
    gasto: 100,
    impresiones: 10000,
    alcance: 6000,
    clicsEnlace: 200,
    compras: 5,
    valorCompras: 400,
    leads: 0,
    clics: 260,
    visitasPaginaDestino: 0,
    visitasPerfilInstagram: 0,
    resultados: 0,
    tipoResultado: "",
    ...p,
  };
}

function snap(filas: MetaAdsFilaDiaria[], extra: Partial<MetaAdsSnapshot> = {}): MetaAdsSnapshot {
  return {
    cuentaId: "123",
    moneda: "EUR",
    zonaHoraria: "Europe/Madrid",
    desde: "2025-06-01",
    hasta: "2026-05-14",
    filas,
    alcancePorRango: [],
    campanas: [],
    alcancePorCampana: [],
    anunciosPorRango: [],
    anuncios: [],
    anunciosDiario: [],
    coberturaAnunciosDiario: null,
    obtenidoEn: "2026-05-15T11:00:00.000Z",
    ...extra,
  };
}

describe("construirAnuncios: ratios", () => {
  it("calcula ctr, cpc, cpm, roas y coste por compra con variación", () => {
    const s = snap([
      fila({ fecha: "2026-05-10" }),
      fila({ fecha: "2026-05-11", campanaId: "2", campana: "Camp B", gasto: 100 }),
      fila({
        fecha: "2026-05-03",
        gasto: 100,
        impresiones: 20000,
        clicsEnlace: 100,
        compras: 2,
        valorCompras: 100,
      }),
    ]);
    const { kpis, moneda } = construirAnuncios(s, PERIODO, MESES);
    expect(moneda).toBe("EUR");
    expect(kpis.gasto).toMatchObject({
      valor: 200,
      anterior: 100,
      variacion: 1,
      formato: "moneda",
    });
    expect(kpis.impresiones.valor).toBe(20000);
    expect(kpis.clicsEnlace.valor).toBe(400);
    expect(kpis.ctr).toMatchObject({ valor: 0.02, anterior: 0.005, formato: "porcentaje" });
    expect(kpis.cpc).toMatchObject({ valor: 0.5, anterior: 1, mejorSiBaja: true });
    expect(kpis.cpm).toMatchObject({ valor: 10, anterior: 5, mejorSiBaja: true });
    expect(kpis.compras.valor).toBe(10);
    expect(kpis.roas).toMatchObject({ valor: 4, anterior: 1, mejorSiBaja: false });
    expect(kpis.costePorCompra).toMatchObject({ valor: 20, anterior: 50, mejorSiBaja: true });
    expect(kpis.gasto.mejorSiBaja).toBe(false);
  });

  it("divisor 0: valor 0 y variación null (también si el anterior tenía valor)", () => {
    const s = snap([
      fila({ clicsEnlace: 0, compras: 0, valorCompras: 0, impresiones: 0, gasto: 0 }),
      fila({ fecha: "2026-05-03" }),
    ]);
    const { kpis, campanas } = construirAnuncios(s, PERIODO, MESES);
    for (const k of [kpis.ctr, kpis.cpc, kpis.cpm, kpis.roas, kpis.costePorCompra]) {
      expect(k).toMatchObject({ valor: 0, anterior: null, variacion: null });
    }
    expect(campanas[0]).toMatchObject({ ctr: null, roas: null, costePorCompra: null });
  });

  it("divisor 0 en el periodo anterior: variación null", () => {
    const s = snap([fila(), fila({ fecha: "2026-05-03", compras: 0, clicsEnlace: 0 })]);
    const { kpis } = construirAnuncios(s, PERIODO, MESES);
    expect(kpis.cpc.valor).toBe(0.5);
    expect(kpis.cpc.variacion).toBeNull();
    expect(kpis.costePorCompra.variacion).toBeNull();
  });

  it("sin filas: todo 0, sin anterior, sin campañas ni NaN", () => {
    const r = construirAnuncios(snap([]), PERIODO, MESES);
    for (const k of Object.values(r.kpis)) {
      expect(k).toMatchObject({ valor: 0, anterior: null, variacion: null });
    }
    expect(r.campanas).toEqual([]);
    expect(SeccionAnuncios.safeParse(r).success).toBe(true);
  });
});

describe("construirAnuncios: alcance", () => {
  it("exacto cuando alcancePorRango coincide con el rango", () => {
    const s = snap([fila(), fila({ fecha: "2026-05-03" })], {
      alcancePorRango: [
        { desde: PERIODO.desde, hasta: PERIODO.hasta, alcance: 4321 },
        { desde: PERIODO.anteriorDesde, hasta: PERIODO.anteriorHasta, alcance: 3000 },
      ],
    });
    const { kpis } = construirAnuncios(s, PERIODO, MESES);
    expect(kpis.alcance).toMatchObject({ valor: 4321, anterior: 3000 });
  });

  it("estimado proporcional a impresiones y acotado por la suma de alcances", () => {
    const s = snap(
      [
        fila({ fecha: "2026-05-10", impresiones: 1000, alcance: 100 }),
        fila({ fecha: "2026-01-10", impresiones: 3000, alcance: 900 }),
      ],
      { alcancePorRango: [{ desde: "2025-06-01", hasta: "2026-05-14", alcance: 800 }] },
    );
    // 800 * 1000/4000 = 200, pero la cota de las filas del rango es 100.
    expect(alcanceEnRango(s, PERIODO.desde, PERIODO.hasta)).toBe(100);
    const s2 = snap(
      [
        fila({ fecha: "2026-05-10", impresiones: 1000, alcance: 900 }),
        fila({ fecha: "2026-01-10", impresiones: 3000, alcance: 900 }),
      ],
      { alcancePorRango: [{ desde: "2025-06-01", hasta: "2026-05-14", alcance: 800 }] },
    );
    expect(alcanceEnRango(s2, PERIODO.desde, PERIODO.hasta)).toBe(200);
  });

  it("sin entradas usa la suma de alcances de las filas y 0 sin impresiones", () => {
    const s = snap([
      fila({ fecha: "2026-05-10", impresiones: 1000, alcance: 100 }),
      fila({ fecha: "2026-01-10", impresiones: 1000, alcance: 100 }),
    ]);
    expect(alcanceEnRango(s, PERIODO.desde, PERIODO.hasta)).toBe(100);
    expect(alcanceEnRango(snap([]), PERIODO.desde, PERIODO.hasta)).toBe(0);
  });
});

describe("construirAnuncios: cobertura", () => {
  it("anterior null si el periodo anterior empieza antes de meta.desde", () => {
    const s = snap([fila(), fila({ fecha: "2026-05-03" })], { desde: "2026-05-05" });
    const { kpis } = construirAnuncios(s, PERIODO, MESES);
    expect(kpis.gasto).toMatchObject({ valor: 100, anterior: null, variacion: null });
    expect(kpis.roas.anterior).toBeNull();
  });

  it("evolución solo con meses cubiertos y valores correctos", () => {
    const s = snap(
      [
        fila({ fecha: "2026-03-10", gasto: 50, compras: 1, valorCompras: 100 }),
        fila({ fecha: "2026-03-11", campanaId: "2", gasto: 50, compras: 1, valorCompras: 100 }),
        fila({ fecha: "2026-05-10" }),
      ],
      { desde: "2026-03-01" },
    );
    const { evolucion } = construirAnuncios(s, PERIODO, MESES);
    expect(evolucion.map((e) => e.clave)).toEqual(["gasto", "compras", "valorCompras", "roas"]);
    expect(evolucion.map((e) => e.formato)).toEqual(["moneda", "decimal", "moneda", "decimal"]);
    const gasto = evolucion[0]!.puntos;
    expect(gasto[0]).toEqual({ mes: "2026-03", valor: 100 });
    expect(gasto.every((x) => x.mes >= "2026-03")).toBe(true);
    expect(evolucion[3]!.puntos.find((x) => x.mes === "2026-03")!.valor).toBe(2);
  });
});

describe("construirAnuncios: campañas", () => {
  it("agrupa por campanaId con nombre y objetivo de la fila más reciente", () => {
    const s = snap([
      fila({ fecha: "2026-05-09", campana: "Vieja", objetivo: "OUTCOME_LEADS", gasto: 10 }),
      fila({ fecha: "2026-05-12", campana: "Nueva", objetivo: "OUTCOME_SALES", gasto: 30 }),
      fila({ fecha: "2026-05-03", campana: "Fuera", gasto: 999 }),
    ]);
    const { campanas } = construirAnuncios(s, PERIODO, MESES);
    expect(campanas).toHaveLength(1);
    expect(campanas[0]).toMatchObject({
      campanaId: "1",
      campana: "Nueva",
      objetivo: "OUTCOME_SALES",
      gasto: 40,
      impresiones: 20000,
      clicsEnlace: 400,
      ctr: 0.02,
      roas: 20,
      costePorCompra: 4,
    });
  });

  it("hasta 100 campañas por gasto con desempate por nombre", () => {
    const filas = Array.from({ length: 105 }, (_, i) =>
      fila({
        campanaId: String(i + 1),
        campana: `C${String(i).padStart(2, "0")}`,
        gasto: i < 5 ? 500 : i,
      }),
    );
    const { campanas } = construirAnuncios(snap(filas), PERIODO, MESES);
    expect(campanas).toHaveLength(100);
    expect(campanas.slice(0, 5).map((c) => c.campana)).toEqual(["C00", "C01", "C02", "C03", "C04"]);
    expect(campanas[5]!.gasto).toBe(104);
  });

  it("es determinista y valida contra el contrato", () => {
    const s = snap([fila(), fila({ campanaId: "2", campana: "B" }), fila({ fecha: "2026-05-03" })]);
    const a = construirAnuncios(s, PERIODO, MESES);
    expect(construirAnuncios(s, PERIODO, MESES)).toEqual(a);
    expect(SeccionAnuncios.safeParse(a).success).toBe(true);
  });
});

describe("alcance: rango desplazado", () => {
  // 30 días de 1000 impresiones; el alcance exacto del actual (7 días) es 3000.
  const filas = Array.from({ length: 30 }, (_, i) =>
    fila({ fecha: `2026-04-${String(i + 1).padStart(2, "0")}`, impresiones: 1000, alcance: 900 }),
  );
  const s = snap(filas, {
    desde: "2026-04-01",
    hasta: "2026-04-30",
    alcancePorRango: [
      { desde: "2026-04-01", hasta: "2026-04-30", alcance: 9000 },
      { desde: "2026-04-10", hasta: "2026-04-16", alcance: 3000 },
    ],
  });

  it("desplazado 1 y 2 días: usa la entrada de duración parecida, no la de histórico", () => {
    expect(alcanceEnRango(s, "2026-04-11", "2026-04-17")).toBe(3000);
    expect(alcanceEnRango(s, "2026-04-12", "2026-04-18")).toBe(3000);
  });

  it("sin solape: comportamiento previo (snapshot completo por cuota de impresiones)", () => {
    const s2 = snap(filas, {
      desde: "2026-04-01",
      hasta: "2026-04-30",
      alcancePorRango: [{ desde: "2026-04-01", hasta: "2026-04-05", alcance: 4000 }],
    });
    // sin entrada del snapshot completo: base = suma de alcances (27000); 7/30 -> 6300, cota 6300
    expect(alcanceEnRango(s2, "2026-04-20", "2026-04-26")).toBe(6300);
  });
});

describe("construirAnuncios: sinDato", () => {
  it("ratios con divisor actual 0 llevan sinDato; los demás no", () => {
    const s = snap([
      fila({ clicsEnlace: 0, compras: 0, valorCompras: 0 }),
      fila({ fecha: "2026-05-03" }),
    ]);
    const { kpis } = construirAnuncios(s, PERIODO, MESES);
    expect(kpis.cpc).toMatchObject({ valor: 0, anterior: null, variacion: null, sinDato: true });
    expect(kpis.costePorCompra.sinDato).toBe(true);
    expect(kpis.ctr.sinDato).toBeUndefined();
    expect(kpis.gasto.sinDato).toBeUndefined();
  });
});
