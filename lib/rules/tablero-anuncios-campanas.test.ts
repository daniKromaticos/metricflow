import { describe, expect, it } from "vitest";
import { SeccionAnuncios, type MetaAdsFilaDiaria, type MetaAdsSnapshot } from "@/lib/contracts";
import { calcularPeriodo, ultimosMeses } from "./periodos";
import { construirAnuncios } from "./tablero-anuncios";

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

const info = (campanaId: string, estado: "activa" | "archivada", nombre = `Info ${campanaId}`) => ({
  campanaId,
  nombre,
  estado,
  presupuesto: { tipo: "diario" as const, importe: 20 },
});

describe("construirAnuncios: tabla de campañas ampliada", () => {
  it("incluye campañas sin actividad no archivadas (a cero) y excluye las archivadas", () => {
    const s = snap([fila({ campanaId: "1" })], {
      campanas: [info("1", "activa"), info("2", "activa"), info("3", "archivada")],
    });
    const r = construirAnuncios(s, PERIODO, MESES);
    expect(r.campanas.map((c) => c.campanaId)).toEqual(["1", "2"]);
    expect(r.campanas[1]).toMatchObject({
      campana: "Info 2",
      estado: "activa",
      presupuesto: { tipo: "diario", importe: 20 },
      gasto: 0,
      resultado: null,
      resultados: 0,
      costePorResultado: null,
      tasaResultados: null,
      ctr: null,
      ctrTodos: null,
      roas: null,
      alcance: null,
    });
    expect(r.totalesCampanas?.numeroCampanas).toBe(2);
    expect(r.presupuestoVisible).toBe(true);
    expect(SeccionAnuncios.safeParse(r).success).toBe(true);
  });

  it("una archivada con actividad sí aparece; sin info en snapshot: estado y presupuesto null", () => {
    const s = snap([fila({ campanaId: "3" }), fila({ campanaId: "9", campana: "Suelta" })], {
      campanas: [info("3", "archivada")],
    });
    const { campanas } = construirAnuncios(s, PERIODO, MESES);
    expect(campanas.find((c) => c.campanaId === "3")?.estado).toBe("archivada");
    expect(campanas.find((c) => c.campanaId === "9")).toMatchObject({
      campana: "Suelta",
      estado: null,
      presupuesto: null,
    });
  });

  it("nombre de MetaCampana prevalece sobre el de la fila; orden gasto desc y nombre", () => {
    const s = snap(
      [
        fila({ campanaId: "1", campana: "Vieja", gasto: 50 }),
        fila({ campanaId: "2", campana: "B", gasto: 50 }),
        fila({ campanaId: "3", campana: "A", gasto: 50 }),
      ],
      { campanas: [info("1", "archivada", "Zeta")] },
    );
    const { campanas } = construirAnuncios(s, PERIODO, MESES);
    expect(campanas.map((c) => c.campana)).toEqual(["A", "B", "Zeta"]);
  });

  it("las campañas activas van primero, aunque gasten menos", () => {
    const s = snap(
      [
        fila({ campanaId: "1", gasto: 500 }),
        fila({ campanaId: "2", gasto: 10 }),
        fila({ campanaId: "3", gasto: 90 }),
      ],
      {
        campanas: [
          info("1", "archivada", "Grande pausada"),
          info("2", "activa", "Pequeña activa"),
          info("3", "activa", "Mediana activa"),
        ],
      },
    );
    const { campanas } = construirAnuncios(s, PERIODO, MESES);
    expect(campanas.map((c) => c.campana)).toEqual([
      "Mediana activa",
      "Pequeña activa",
      "Grande pausada",
    ]);
  });

  it("resultado dominante: tipo más frecuente, desempate por más resultados; vacío no cuenta", () => {
    const s = snap([
      fila({ fecha: "2026-05-08", tipoResultado: "profile_visit_view", resultados: 10 }),
      fila({ fecha: "2026-05-09", tipoResultado: "actions:link_click", resultados: 50 }),
      fila({ fecha: "2026-05-10", tipoResultado: "", resultados: 0 }),
      fila({ fecha: "2026-05-11", tipoResultado: "", resultados: 0 }),
    ]);
    const c = construirAnuncios(s, PERIODO, MESES).campanas[0]!;
    expect(c.resultado).toEqual({
      tipo: "actions:link_click",
      etiqueta: "Clics en el enlace",
      etiquetaCoste: "Por clic en el enlace",
    });
    expect(c.resultados).toBe(60);
    const sinTipo = construirAnuncios(snap([fila()]), PERIODO, MESES).campanas[0]!;
    expect(sinTipo.resultado).toBeNull();
  });

  it("indicador desconocido usa la etiqueta genérica y nunca el texto crudo", () => {
    const s = snap([fila({ tipoResultado: "algo:raro", resultados: 4, gasto: 8 })]);
    const c = construirAnuncios(s, PERIODO, MESES).campanas[0]!;
    expect(c.resultado).toEqual({
      tipo: "algo:raro",
      etiqueta: "Resultados",
      etiquetaCoste: "Por resultado",
    });
    expect(c.costePorResultado).toBe(2);
  });

  it("caso real del spike: Navidad 20107 visitas al perfil con gasto 543,40 -> coste 0,0270", () => {
    const s = snap([
      fila({
        campanaId: "11",
        campana: "Navidad",
        gasto: 543.4,
        impresiones: 400000,
        resultados: 20107,
        tipoResultado: "profile_visit_view",
        visitasPerfilInstagram: 20107,
      }),
      fila({
        campanaId: "12",
        campana: "Web",
        gasto: 100,
        resultados: 20777,
        tipoResultado: "actions:omni_landing_page_view",
        visitasPaginaDestino: 20777,
      }),
    ]);
    const r = construirAnuncios(s, PERIODO, MESES);
    const nav = r.campanas.find((c) => c.campana === "Navidad")!;
    expect(nav.resultado?.etiqueta).toBe("Visitas al perfil de Instagram");
    expect(nav.costePorResultado).toBeCloseTo(0.027, 4);
    expect(nav.tasaResultados).toBeCloseTo(20107 / 400000, 10);
    const web = r.campanas.find((c) => c.campana === "Web")!;
    expect(web.resultado?.etiqueta).toBe("Visitas a la página de destino");
    // mezcla de tipos: totales en «Conversiones múltiples»
    expect(r.totalesCampanas).toMatchObject({
      resultado: null,
      resultados: null,
      costePorResultado: null,
      visitasPerfilInstagram: 20107,
      visitasPaginaDestino: 20777,
    });
  });

  it("totales con la misma etiqueta: suma de resultados y coste sobre el gasto de esas filas", () => {
    const s = snap(
      [
        fila({
          campanaId: "1",
          gasto: 100,
          resultados: 10,
          tipoResultado: "actions:omni_landing_page_view",
        }),
        fila({
          campanaId: "2",
          campana: "B",
          gasto: 50,
          resultados: 15,
          tipoResultado: "actions:landing_page_view",
        }),
        fila({ campanaId: "3", campana: "Sin resultado", gasto: 1000 }),
      ],
      { campanas: [info("4", "activa")] },
    );
    const t = construirAnuncios(s, PERIODO, MESES).totalesCampanas!;
    expect(t.resultado?.etiqueta).toBe("Visitas a la página de destino");
    expect(t.resultados).toBe(25);
    expect(t.costePorResultado).toBe(6);
    expect(t.gasto).toBe(1150);
    expect(t.numeroCampanas).toBe(4);
    expect(t.ctrTodos).toBeCloseTo(780 / 30000, 10);
    expect(t.clics).toBe(780);
  });

  it("totales sin ningún resultado: resultado, resultados y coste null y mixto=false", () => {
    const t = construirAnuncios(snap([fila()]), PERIODO, MESES).totalesCampanas!;
    expect(t).toMatchObject({
      resultado: null,
      resultados: null,
      costePorResultado: null,
      mixto: false,
    });
  });

  it("mixto: una etiqueta -> false con total; varias -> true con nulls", () => {
    const una = snap([fila({ resultados: 10, tipoResultado: "actions:link_click" })]);
    expect(construirAnuncios(una, PERIODO, MESES).totalesCampanas).toMatchObject({
      mixto: false,
      resultados: 10,
      costePorResultado: 10,
    });
    const varias = snap([
      fila({ resultados: 10, tipoResultado: "actions:link_click" }),
      fila({ campanaId: "2", campana: "B", resultados: 5, tipoResultado: "profile_visit_view" }),
    ]);
    expect(construirAnuncios(varias, PERIODO, MESES).totalesCampanas).toMatchObject({
      mixto: true,
      resultado: null,
      resultados: null,
      costePorResultado: null,
    });
  });

  it("totales sobre TODAS las campañas aunque la tabla muestre solo 100", () => {
    const filas = Array.from({ length: 105 }, (_, i) =>
      fila({
        campanaId: String(i + 1),
        campana: `C${String(i).padStart(3, "0")}`,
        gasto: 10,
        impresiones: 100,
        clics: 2,
        clicsEnlace: 1,
        resultados: 1,
        tipoResultado: "actions:link_click",
      }),
    );
    const r = construirAnuncios(snap(filas), PERIODO, MESES);
    expect(r.campanas).toHaveLength(100);
    expect(r.totalesCampanas).toMatchObject({
      numeroCampanas: 105,
      gasto: 1050,
      impresiones: 10500,
      clics: 210,
      clicsEnlace: 105,
      resultados: 105,
      costePorResultado: 10,
      mixto: false,
    });
  });

  it("tasaResultados es null si la campaña no tiene tipo de resultado", () => {
    const sin = construirAnuncios(snap([fila({ resultados: 5 })]), PERIODO, MESES).campanas[0]!;
    expect(sin.resultado).toBeNull();
    expect(sin.tasaResultados).toBeNull();
    const con = construirAnuncios(
      snap([fila({ resultados: 5, tipoResultado: "actions:link_click" })]),
      PERIODO,
      MESES,
    ).campanas[0]!;
    expect(con.tasaResultados).toBe(0.0005);
  });

  it("totales sin campañas: ceros y ratios null", () => {
    const t = construirAnuncios(snap([]), PERIODO, MESES).totalesCampanas!;
    expect(t).toMatchObject({ numeroCampanas: 0, gasto: 0, alcance: null, ctrTodos: null });
  });

  it("alcance por campaña solo si el rango coincide exactamente; nunca suma", () => {
    const s = snap([fila({ campanaId: "1" }), fila({ campanaId: "2", campana: "B" })], {
      alcancePorCampana: [
        { campanaId: "1", desde: PERIODO.desde, hasta: PERIODO.hasta, alcance: 777 },
        { campanaId: "2", desde: PERIODO.desde, hasta: "2026-05-13", alcance: 555 },
        { campanaId: "2", desde: PERIODO.anteriorDesde, hasta: PERIODO.anteriorHasta, alcance: 1 },
      ],
    });
    const r = construirAnuncios(s, PERIODO, MESES);
    expect(r.campanas.find((c) => c.campanaId === "1")?.alcance).toBe(777);
    expect(r.campanas.find((c) => c.campanaId === "2")?.alcance).toBeNull();
    expect(r.totalesCampanas?.alcance).toBeNull();
  });

  it("alcance de los totales: el exacto de la cuenta; null si solo hay estimado", () => {
    const exacto = snap([fila()], {
      alcancePorRango: [{ desde: PERIODO.desde, hasta: PERIODO.hasta, alcance: 4321 }],
    });
    const r = construirAnuncios(exacto, PERIODO, MESES);
    expect(r.totalesCampanas?.alcance).toBe(4321);
    expect(r.kpis.alcance.valor).toBe(4321);
    expect(construirAnuncios(snap([fila()]), PERIODO, MESES).totalesCampanas?.alcance).toBeNull();
  });

  it("ratios de la fila: con divisor 0 son null; con datos, valores exactos", () => {
    const c = construirAnuncios(
      snap([fila({ impresiones: 0, clics: 0, clicsEnlace: 0, resultados: 0, gasto: 0 })]),
      PERIODO,
      MESES,
    ).campanas[0]!;
    expect(c).toMatchObject({
      ctr: null,
      ctrTodos: null,
      tasaResultados: null,
      costePorResultado: null,
    });
    const ok = construirAnuncios(
      snap([fila({ resultados: 20, tipoResultado: "actions:link_click" })]),
      PERIODO,
      MESES,
    ).campanas[0]!;
    expect(ok.ctr).toBe(0.02);
    expect(ok.ctrTodos).toBe(0.026);
    expect(ok.tasaResultados).toBe(0.002);
    expect(ok.costePorResultado).toBe(5);
  });
});
