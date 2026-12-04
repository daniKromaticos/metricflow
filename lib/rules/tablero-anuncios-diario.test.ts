import { describe, expect, it } from "vitest";
import type {
  MetaAdsSnapshot,
  MetaAnuncio,
  MetaAnuncioDiario,
  MetaAnuncioPeriodo,
  PeriodoComparado,
} from "@/lib/contracts";
import { construirAnuncios, construirTablaAnuncios } from "./tablero-anuncios";
import { ultimosMeses } from "./periodos";

// Actual: 2026-05-08..14 (7 días). Anterior: 2026-05-01..07.
const ACTUAL = { desde: "2026-05-08", hasta: "2026-05-14" };
const PERSONALIZADO: PeriodoComparado = {
  ...ACTUAL,
  anteriorDesde: "2026-05-01",
  anteriorHasta: "2026-05-07",
  mesParcial: "2026-05",
  personalizado: true,
};
const PRESET: PeriodoComparado = { ...PERSONALIZADO, personalizado: undefined, preset: "7d" };
const COBERTURA = { desde: "2026-01-15", hasta: "2026-05-14" };
const MESES = ultimosMeses(new Date("2026-05-15T12:00:00Z"), 12);

function dia(fecha: string, p: Partial<MetaAnuncioDiario> = {}): MetaAnuncioDiario {
  return {
    fecha,
    anuncioId: "10",
    anuncio: "Anuncio A",
    conjunto: "Conjunto 1",
    campanaId: "1",
    gasto: 10,
    impresiones: 1000,
    alcance: 800,
    clicsEnlace: 20,
    clics: 30,
    compras: 1,
    valorCompras: 40,
    resultados: 2,
    tipoResultado: "actions:link_click",
    ...p,
  };
}

function info(p: Partial<MetaAnuncio> = {}): MetaAnuncio {
  return {
    anuncioId: "10",
    nombre: "Anuncio A",
    campanaId: "1",
    estado: "activa",
    miniatura: "https://scontent.fbcdn.net/a.jpg",
    miniaturaGrande: null,
    enlaces: { instagram: null, facebook: null, vistaPrevia: "https://fb.me/xyz" },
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
    coberturaAnunciosDiario: COBERTURA,
    obtenidoEn: "2026-05-15T11:00:00.000Z",
    ...extra,
  };
}

function periodoDe(desde: string, hasta: string): PeriodoComparado {
  return { ...PERSONALIZADO, desde, hasta };
}

describe("tabla de anuncios: rango personalizado desde el diario", () => {
  it("motivo rango_largo: 60 días exactos sí, 61 no", () => {
    // 60 días: 2026-03-16..2026-05-14
    const s = snap({ anunciosDiario: [dia("2026-04-01")] });
    const ok = construirTablaAnuncios(s, periodoDe("2026-03-16", "2026-05-14"));
    expect(ok.tablaAnunciosDisponible).toBe(true);
    expect(ok.motivoSinTablaAnuncios).toBeUndefined();
    const largo = construirTablaAnuncios(s, periodoDe("2026-03-15", "2026-05-14"));
    expect(largo.tablaAnunciosDisponible).toBe(false);
    expect(largo.tablaAnuncios).toEqual([]);
    expect(largo.motivoSinTablaAnuncios).toBe("rango_largo");
  });

  it("rango_largo tiene prioridad sobre sin_historico_diario", () => {
    const r = construirTablaAnuncios(
      snap({ coberturaAnunciosDiario: null }),
      periodoDe("2026-01-01", "2026-05-14"),
    );
    expect(r.motivoSinTablaAnuncios).toBe("rango_largo");
  });

  it("motivo sin_historico_diario: cobertura null", () => {
    const r = construirTablaAnuncios(snap({ coberturaAnunciosDiario: null }), PERSONALIZADO);
    expect(r).toMatchObject({
      tablaAnunciosDisponible: false,
      motivoSinTablaAnuncios: "sin_historico_diario",
      coberturaAnunciosDiario: null,
    });
  });

  it("motivo fuera_de_cobertura: empieza antes, termina después, y devuelve la cobertura", () => {
    const antes = construirTablaAnuncios(snap(), periodoDe("2026-01-14", "2026-02-01"));
    expect(antes.motivoSinTablaAnuncios).toBe("fuera_de_cobertura");
    expect(antes.coberturaAnunciosDiario).toEqual(COBERTURA);
    const despues = construirTablaAnuncios(snap(), periodoDe("2026-05-10", "2026-05-15"));
    expect(despues.motivoSinTablaAnuncios).toBe("fuera_de_cobertura");
    // Límites exactos de la cobertura: dentro.
    const justo = construirTablaAnuncios(
      snap({ coberturaAnunciosDiario: { desde: "2026-05-13", hasta: "2026-05-14" } }),
      periodoDe("2026-05-13", "2026-05-14"),
    );
    expect(justo.tablaAnunciosDisponible).toBe(true);
  });

  it("preset no pedido: sin_sincronizar", () => {
    const r = construirTablaAnuncios(snap(), PRESET);
    expect(r.motivoSinTablaAnuncios).toBe("sin_sincronizar");
    expect(r.coberturaAnunciosDiario).toEqual(COBERTURA);
  });

  it("agrega por anuncio dentro del rango (ignora días fuera) y calcula ratios", () => {
    const s = snap({
      anuncios: [info()],
      anunciosDiario: [
        dia("2026-05-07"), // fuera (anterior)
        dia("2026-05-08"),
        dia("2026-05-09", {
          gasto: 30,
          impresiones: 3000,
          clicsEnlace: 40,
          clics: 50,
          compras: 2,
          valorCompras: 60,
          resultados: 4,
        }),
        dia("2026-05-09", { anuncioId: "11", anuncio: "B", gasto: 5, impresiones: 100 }),
      ],
    });
    const { tablaAnuncios } = construirTablaAnuncios(s, PERSONALIZADO);
    expect(tablaAnuncios.map((f) => f.anuncioId)).toEqual(["10", "11"]);
    expect(tablaAnuncios[0]).toMatchObject({
      anuncioId: "10",
      campana: "Camp A",
      estado: "activa",
      miniatura: "https://scontent.fbcdn.net/a.jpg",
      gasto: 40,
      impresiones: 4000,
      clicsEnlace: 60,
      compras: 3,
      valorCompras: 100,
      resultados: 6,
      ctr: 60 / 4000,
      costePorResultado: 40 / 6,
      roas: 2.5,
    });
    expect(tablaAnuncios[1]!.estado).toBeNull();
  });

  it("alcance siempre null (nunca se suman alcances)", () => {
    const s = snap({ anunciosDiario: [dia("2026-05-08"), dia("2026-05-09")] });
    expect(construirTablaAnuncios(s, PERSONALIZADO).tablaAnuncios[0]!.alcance).toBeNull();
  });

  it("nombre y conjunto de la fila más reciente; tipoResultado de la más reciente no vacía", () => {
    const s = snap({
      anunciosDiario: [
        dia("2026-05-12", { anuncio: "Nuevo", conjunto: "Conj nuevo", tipoResultado: "" }),
        dia("2026-05-08", {
          anuncio: "Viejo",
          conjunto: "Conj viejo",
          tipoResultado: "actions:link_click",
        }),
        dia("2026-05-10", { anuncio: "Medio", tipoResultado: "actions:purchase" }),
      ],
    });
    const f = construirTablaAnuncios(s, PERSONALIZADO).tablaAnuncios[0]!;
    expect(f.anuncio).toBe("Nuevo");
    expect(f.conjunto).toBe("Conj nuevo");
    expect(f.resultado).not.toBeNull();
    // La de la fila 05-10 (más reciente con indicador) y no la de 05-08.
    const solo = construirTablaAnuncios(
      snap({ anunciosDiario: [dia("2026-05-10", { tipoResultado: "actions:purchase" })] }),
      PERSONALIZADO,
    ).tablaAnuncios[0]!;
    expect(f.resultado).toEqual(solo.resultado);
  });

  it("filtra sin actividad, ordena activas primero y limita a 100", () => {
    const s = snap({
      anuncios: [info({ anuncioId: "2", estado: "activa" })],
      anunciosDiario: [
        dia("2026-05-09", { anuncioId: "1", anuncio: "Pausado", gasto: 500 }),
        dia("2026-05-09", { anuncioId: "2", anuncio: "Activo", gasto: 5 }),
        dia("2026-05-09", { anuncioId: "3", gasto: 0, impresiones: 0 }),
      ],
    });
    const ids = construirTablaAnuncios(s, PERSONALIZADO).tablaAnuncios.map((f) => f.anuncioId);
    expect(ids).toEqual(["2", "1"]);
    const muchos = Array.from({ length: 120 }, (_, i) =>
      dia("2026-05-09", { anuncioId: String(i + 1), anuncio: `A${i + 1}`, gasto: i + 1 }),
    );
    expect(
      construirTablaAnuncios(snap({ anunciosDiario: muchos }), PERSONALIZADO).tablaAnuncios,
    ).toHaveLength(100);
  });

  it("construirAnuncios propaga motivo y cobertura a la sección", () => {
    const r = construirAnuncios(snap(), periodoDe("2026-01-01", "2026-05-14"), MESES);
    expect(r.tablaAnunciosDisponible).toBe(false);
    expect(r.motivoSinTablaAnuncios).toBe("rango_largo");
    expect(r.coberturaAnunciosDiario).toEqual(COBERTURA);
    const ok = construirAnuncios(
      snap({ anunciosDiario: [dia("2026-05-09")] }),
      PERSONALIZADO,
      MESES,
    );
    expect(ok.tablaAnunciosDisponible).toBe(true);
    expect(ok.motivoSinTablaAnuncios).toBeUndefined();
  });
});

describe("tabla de anuncios: variación frente al periodo anterior", () => {
  it("personalizado: (actual − anterior) / anterior y ratios comparados por periodo", () => {
    const s = snap({
      anunciosDiario: [
        // Anterior: gasto 10, impr 1000, clics enlace 10, resultados 2, compras 1, valor 20.
        dia("2026-05-03", {
          gasto: 10,
          impresiones: 1000,
          clicsEnlace: 10,
          resultados: 2,
          compras: 1,
          valorCompras: 20,
        }),
        // Actual: gasto 30, impr 1500, clics enlace 30, resultados 3, compras 3, valor 120.
        dia("2026-05-10", {
          gasto: 30,
          impresiones: 1500,
          clicsEnlace: 30,
          resultados: 3,
          compras: 3,
          valorCompras: 120,
        }),
      ],
    });
    const v = construirTablaAnuncios(s, PERSONALIZADO).tablaAnuncios[0]!.variacion!;
    expect(v.gasto).toBeCloseTo(2);
    expect(v.impresiones).toBeCloseTo(0.5);
    expect(v.clicsEnlace).toBeCloseTo(2);
    expect(v.resultados).toBeCloseTo(0.5);
    expect(v.compras).toBeCloseTo(2);
    expect(v.valorCompras).toBeCloseTo(5);
    // ctr: 0.02 vs 0.01; coste/resultado: 10 vs 5; roas: 4 vs 2.
    expect(v.ctr).toBeCloseTo(1);
    expect(v.costePorResultado).toBeCloseTo(1);
    expect(v.roas).toBeCloseTo(1);
  });

  it("anuncio sin actividad en el anterior (anterior 0): todo null", () => {
    const s = snap({ anunciosDiario: [dia("2026-05-10")] });
    const v = construirTablaAnuncios(s, PERSONALIZADO).tablaAnuncios[0]!.variacion;
    expect(v).toEqual({
      resultados: null,
      costePorResultado: null,
      gasto: null,
      impresiones: null,
      clicsEnlace: null,
      ctr: null,
      compras: null,
      valorCompras: null,
      roas: null,
    });
  });

  it("ratio nulo en el actual (sin resultados): costePorResultado null; anterior con 0 en una métrica: null solo esa", () => {
    const s = snap({
      anunciosDiario: [
        dia("2026-05-03", { compras: 0, valorCompras: 0, resultados: 2 }),
        dia("2026-05-10", { resultados: 0 }),
      ],
    });
    const v = construirTablaAnuncios(s, PERSONALIZADO).tablaAnuncios[0]!.variacion!;
    expect(v.costePorResultado).toBeNull();
    expect(v.resultados).toBeCloseTo(-1);
    expect(v.compras).toBeNull();
    expect(v.roas).toBeNull();
    expect(v.gasto).toBeCloseTo(0);
  });

  it("anterior no cubierto: variacion null en todas las filas", () => {
    const s = snap({
      coberturaAnunciosDiario: { desde: "2026-05-02", hasta: "2026-05-14" }, // el anterior empieza el 05-01
      anunciosDiario: [dia("2026-05-03"), dia("2026-05-10")],
    });
    const { tablaAnuncios } = construirTablaAnuncios(s, PERSONALIZADO);
    expect(tablaAnuncios).toHaveLength(1);
    expect(tablaAnuncios[0]!.variacion).toBeNull();
  });

  it("anterior cubierto justo en el límite de la cobertura", () => {
    const s = snap({
      coberturaAnunciosDiario: { desde: "2026-05-01", hasta: "2026-05-14" },
      anunciosDiario: [dia("2026-05-01"), dia("2026-05-10")],
    });
    expect(construirTablaAnuncios(s, PERSONALIZADO).tablaAnuncios[0]!.variacion).not.toBeNull();
  });

  const delPreset = (p: Partial<MetaAnuncioPeriodo> = {}): MetaAnuncioPeriodo => ({
    anuncioId: "10",
    anuncio: "Anuncio A",
    conjunto: "Conjunto 1",
    campanaId: "1",
    ...ACTUAL,
    gasto: 20,
    impresiones: 2000,
    alcance: 1500,
    clicsEnlace: 40,
    clics: 50,
    compras: 2,
    valorCompras: 80,
    resultados: 4,
    tipoResultado: "actions:link_click",
    ...p,
  });

  it("preset: valor actual de anunciosPorRango (alcance exacto), anterior del diario", () => {
    const s = snap({
      anunciosPorRango: [delPreset()],
      anunciosDiario: [
        dia("2026-05-03", {
          gasto: 10,
          impresiones: 1000,
          clicsEnlace: 10,
          resultados: 2,
          compras: 1,
          valorCompras: 20,
        }),
      ],
    });
    const { tablaAnuncios } = construirTablaAnuncios(s, PRESET);
    const f = tablaAnuncios[0]!;
    expect(f.alcance).toBe(1500);
    expect(f.gasto).toBe(20);
    expect(f.variacion).toMatchObject({
      gasto: 1,
      impresiones: 1,
      resultados: 1,
      compras: 1,
      valorCompras: 3,
    });
    expect(f.variacion!.ctr).toBeCloseTo(1);
    expect(f.variacion!.roas).toBeCloseTo(1);
  });

  it("tipo de resultado distinto: resultados y costePorResultado null, el resto se calcula", () => {
    const s = snap({
      anunciosDiario: [
        dia("2026-05-03", { tipoResultado: "messaging" }),
        dia("2026-05-10", { gasto: 20, tipoResultado: "actions:purchase" }),
      ],
    });
    const v = construirTablaAnuncios(s, PERSONALIZADO).tablaAnuncios[0]!.variacion!;
    expect(v.resultados).toBeNull();
    expect(v.costePorResultado).toBeNull();
    expect(v.gasto).toBeCloseTo(1);
    expect(v.impresiones).toBeCloseTo(0);
    expect(v.ctr).toBeCloseTo(0);
    expect(v.roas).toBeCloseTo(-0.5);
  });

  it("tipo igual calcula; tipo vacío en cualquiera de los dos lados da null", () => {
    const calc = (ant: string, act: string) =>
      construirTablaAnuncios(
        snap({
          anunciosDiario: [
            dia("2026-05-03", { tipoResultado: ant }),
            dia("2026-05-10", { resultados: 4, tipoResultado: act }),
          ],
        }),
        PERSONALIZADO,
      ).tablaAnuncios[0]!.variacion!;
    expect(calc("messaging", "messaging").resultados).toBeCloseTo(1);
    expect(calc("messaging", "messaging").costePorResultado).toBeCloseTo(-0.5);
    expect(calc("", "messaging").resultados).toBeNull();
    expect(calc("messaging", "").costePorResultado).toBeNull();
  });

  it("el tipo del anterior es el de la fila más reciente con indicador", () => {
    const s = snap({
      anunciosDiario: [
        dia("2026-05-01", { tipoResultado: "messaging" }),
        dia("2026-05-05", { tipoResultado: "actions:link_click" }),
        dia("2026-05-06", { tipoResultado: "" }),
        dia("2026-05-10", { tipoResultado: "actions:link_click" }),
      ],
    });
    const v = construirTablaAnuncios(s, PERSONALIZADO).tablaAnuncios[0]!.variacion!;
    expect(v.resultados).not.toBeNull();
  });

  it("preset: tipo de anunciosPorRango distinto al del diario anterior: resultados null", () => {
    const s = snap({
      anunciosPorRango: [delPreset({ tipoResultado: "actions:purchase" })],
      anunciosDiario: [dia("2026-05-03", { tipoResultado: "messaging" })],
    });
    const v = construirTablaAnuncios(s, PRESET).tablaAnuncios[0]!.variacion!;
    expect(v.resultados).toBeNull();
    expect(v.costePorResultado).toBeNull();
    expect(v.gasto).toBeCloseTo(1);
  });

  it("preset con anterior fuera de cobertura (p. ej. 90d): variacion null", () => {
    const s = snap({
      coberturaAnunciosDiario: null,
      anunciosPorRango: [delPreset()],
    });
    const r = construirTablaAnuncios(s, PRESET);
    expect(r.tablaAnunciosDisponible).toBe(true);
    expect(r.tablaAnuncios[0]!.variacion).toBeNull();
    expect(r.coberturaAnunciosDiario).toBeNull();
  });
});
