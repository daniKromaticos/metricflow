import { describe, expect, it } from "vitest";
import type {
  MetaAdsSnapshot,
  MetaAnuncio,
  MetaAnuncioPeriodo,
  PeriodoComparado,
} from "@/lib/contracts";
import { construirAnuncios, construirTablaAnuncios } from "./tablero-anuncios";
import { ultimosMeses } from "./periodos";

const PERIODO: PeriodoComparado = {
  preset: "7d",
  desde: "2026-05-08",
  hasta: "2026-05-14",
  anteriorDesde: "2026-05-01",
  anteriorHasta: "2026-05-07",
  mesParcial: "2026-05",
};
const PERSONALIZADO: PeriodoComparado = { ...PERIODO, preset: undefined, personalizado: true };
const MESES = ultimosMeses(new Date("2026-05-15T12:00:00Z"), 12);

function anuncio(p: Partial<MetaAnuncioPeriodo> = {}): MetaAnuncioPeriodo {
  return {
    anuncioId: "10",
    anuncio: "Anuncio A",
    conjunto: "Conjunto 1",
    campanaId: "1",
    desde: PERIODO.desde,
    hasta: PERIODO.hasta,
    gasto: 100,
    impresiones: 10000,
    alcance: 6000,
    clicsEnlace: 200,
    clics: 260,
    compras: 5,
    valorCompras: 400,
    resultados: 20,
    tipoResultado: "",
    ...p,
  };
}

function datos(p: Partial<MetaAnuncio> = {}): MetaAnuncio {
  return {
    anuncioId: "10",
    nombre: "Anuncio A",
    campanaId: "1",
    estado: "activa",
    miniatura: "https://scontent.fbcdn.net/a.jpg",
    miniaturaGrande: "https://scontent.fbcdn.net/a-600.jpg",
    enlaces: {
      instagram: "https://www.instagram.com/p/abc/",
      facebook: "https://www.facebook.com/1_2",
      vistaPrevia: "https://fb.me/xyz",
    },
    ...p,
  };
}

function snap(extra: Partial<MetaAdsSnapshot> = {}): MetaAdsSnapshot {
  return {
    cuentaId: "123",
    moneda: "EUR",
    zonaHoraria: "Europe/Madrid",
    desde: "2025-06-01",
    hasta: "2026-05-14",
    filas: [],
    alcancePorRango: [],
    campanas: [
      {
        campanaId: "1",
        nombre: "Camp A",
        estado: "activa",
        presupuesto: { tipo: "diario", importe: 20 },
      },
    ],
    alcancePorCampana: [],
    anunciosPorRango: [],
    anuncios: [],
    anunciosDiario: [],
    coberturaAnunciosDiario: null,
    obtenidoEn: "2026-05-15T11:00:00.000Z",
    ...extra,
  };
}

describe("construirTablaAnuncios", () => {
  it("rango coincidente: fila con campaña, estado, miniatura y fórmulas exactas", () => {
    const s = snap({
      anunciosPorRango: [anuncio({ tipoResultado: "actions:link_click" })],
      anuncios: [datos()],
    });
    const { tablaAnuncios, tablaAnunciosDisponible } = construirTablaAnuncios(s, PERIODO);
    expect(tablaAnunciosDisponible).toBe(true);
    expect(tablaAnuncios).toHaveLength(1);
    expect(tablaAnuncios[0]).toMatchObject({
      anuncioId: "10",
      campana: "Camp A",
      estado: "activa",
      miniatura: "https://scontent.fbcdn.net/a.jpg",
      ctr: 0.02,
      costePorResultado: 5,
      roas: 4,
      resultados: 20,
    });
    expect(tablaAnuncios[0]!.resultado).not.toBeNull();
  });

  it("ignora entradas de otros rangos", () => {
    const s = snap({
      anunciosPorRango: [anuncio(), anuncio({ anuncioId: "11", hasta: "2026-05-13" })],
    });
    const { tablaAnuncios } = construirTablaAnuncios(s, PERIODO);
    expect(tablaAnuncios.map((f) => f.anuncioId)).toEqual(["10"]);
  });

  it("rango personalizado sin diario: vacía, no disponible, aunque haya un rango idéntico", () => {
    const s = snap({ anunciosPorRango: [anuncio()] });
    expect(construirTablaAnuncios(s, PERSONALIZADO)).toEqual({
      tablaAnuncios: [],
      tablaAnunciosDisponible: false,
      motivoSinTablaAnuncios: "sin_historico_diario",
      coberturaAnunciosDiario: null,
    });
  });

  it("preset sin anuncios activos: disponible y vacía (el rango se pidió por campaña)", () => {
    const s = snap({
      alcancePorCampana: [
        { campanaId: "1", desde: PERIODO.desde, hasta: PERIODO.hasta, alcance: 10 },
      ],
    });
    expect(construirTablaAnuncios(s, PERIODO)).toEqual({
      tablaAnuncios: [],
      tablaAnunciosDisponible: true,
      coberturaAnunciosDiario: null,
    });
  });

  it("preset cuyo rango no se pidió: vacía y no disponible", () => {
    expect(construirTablaAnuncios(snap(), PERIODO)).toEqual({
      tablaAnuncios: [],
      tablaAnunciosDisponible: false,
      motivoSinTablaAnuncios: "sin_sincronizar",
      coberturaAnunciosDiario: null,
    });
  });

  it("ratios con divisor 0 son null (nunca NaN ni Infinity)", () => {
    const s = snap({
      anunciosPorRango: [anuncio({ gasto: 0, impresiones: 500, resultados: 0, valorCompras: 0 })],
    });
    const f = construirTablaAnuncios(s, PERIODO).tablaAnuncios[0]!;
    expect(f.costePorResultado).toBeNull();
    expect(f.roas).toBeNull();
    expect(f.ctr).toBe(0.4);
    const g = construirTablaAnuncios(
      snap({ anunciosPorRango: [anuncio({ impresiones: 0, gasto: 10 })] }),
      PERIODO,
    ).tablaAnuncios[0]!;
    expect(g.ctr).toBeNull();
  });

  it('anuncio sin entrada en meta.anuncios: estado y miniatura null; campaña desconocida: ""', () => {
    const s = snap({ anunciosPorRango: [anuncio({ campanaId: "99" })] });
    const f = construirTablaAnuncios(s, PERIODO).tablaAnuncios[0]!;
    expect(f).toMatchObject({ estado: null, miniatura: null, campana: "", resultado: null });
  });

  it("excluye anuncios con impresiones y gasto a cero", () => {
    const s = snap({
      anunciosPorRango: [
        anuncio({ anuncioId: "1", gasto: 0, impresiones: 0 }),
        anuncio({ anuncioId: "2", gasto: 0, impresiones: 1 }),
        anuncio({ anuncioId: "3", gasto: 1, impresiones: 0 }),
      ],
    });
    const ids = construirTablaAnuncios(s, PERIODO).tablaAnuncios.map((f) => f.anuncioId);
    expect(ids.sort()).toEqual(["2", "3"]);
  });

  it("orden por gasto desc y desempate por nombre", () => {
    const s = snap({
      anunciosPorRango: [
        anuncio({ anuncioId: "1", anuncio: "B", gasto: 50 }),
        anuncio({ anuncioId: "2", anuncio: "A", gasto: 50 }),
        anuncio({ anuncioId: "3", anuncio: "C", gasto: 90 }),
      ],
    });
    const ids = construirTablaAnuncios(s, PERIODO).tablaAnuncios.map((f) => f.anuncioId);
    expect(ids).toEqual(["3", "2", "1"]);
  });

  it("los anuncios activos van primero, aunque gasten menos (y sin datos de /ads, al final)", () => {
    const s = snap({
      anunciosPorRango: [
        anuncio({ anuncioId: "1", anuncio: "Pausado grande", gasto: 500 }),
        anuncio({ anuncioId: "2", anuncio: "Activo pequeño", gasto: 5 }),
        anuncio({ anuncioId: "3", anuncio: "Sin datos", gasto: 900 }),
        anuncio({ anuncioId: "4", anuncio: "Activo mediano", gasto: 60 }),
      ],
      anuncios: [
        datos({ anuncioId: "1", estado: "en_pausa" }),
        datos({ anuncioId: "2", estado: "activa" }),
        datos({ anuncioId: "4", estado: "activa" }),
      ],
    });
    const ids = construirTablaAnuncios(s, PERIODO).tablaAnuncios.map((f) => f.anuncioId);
    expect(ids).toEqual(["4", "2", "3", "1"]);
  });

  it("máximo 100 filas, las de más gasto", () => {
    const muchos = Array.from({ length: 120 }, (_, i) =>
      anuncio({ anuncioId: String(i + 1), anuncio: `Anuncio ${i + 1}`, gasto: i + 1 }),
    );
    const { tablaAnuncios } = construirTablaAnuncios(snap({ anunciosPorRango: muchos }), PERIODO);
    expect(tablaAnuncios).toHaveLength(100);
    expect(tablaAnuncios[0]!.gasto).toBe(120);
    expect(tablaAnuncios[99]!.gasto).toBe(21);
  });

  it("construirAnuncios incluye la tabla y su disponibilidad", () => {
    const r = construirAnuncios(snap({ anunciosPorRango: [anuncio()] }), PERIODO, MESES);
    expect(r.tablaAnunciosDisponible).toBe(true);
    expect(r.tablaAnuncios).toHaveLength(1);
  });
});
