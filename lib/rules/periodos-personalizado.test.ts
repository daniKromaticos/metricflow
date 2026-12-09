import { describe, expect, it } from "vitest";
import {
  PeriodoComparado,
  TableroCliente,
  type Ga4FilaDiaria,
  type Ga4Snapshot,
  type MetaAdsSnapshot,
} from "@/lib/contracts";
import {
  calcularPeriodoPersonalizado,
  calcularPeriodoPreset,
  limitesDelPeriodo,
  resolverPeriodo,
} from "./periodos";
import { construirTablero } from "./tablero";

// hoy = 2026-05-15 en Caracas → maximo 2026-05-14; serie de 12 meses desde 2025-06.
const AHORA = new Date("2026-05-15T12:00:00Z");
const OBTENIDO = "2026-05-15T11:00:00.000Z";

describe("limitesDelPeriodo", () => {
  it("minimo = primer día de la serie de 12 meses y maximo = ayer", () => {
    expect(limitesDelPeriodo(AHORA)).toEqual({ minimo: "2025-06-01", maximo: "2026-05-14" });
  });
  it("cambio de año: enero", () => {
    expect(limitesDelPeriodo(new Date("2026-01-01T12:00:00Z"))).toEqual({
      minimo: "2025-02-01",
      maximo: "2025-12-31",
    });
  });
});

describe("calcularPeriodoPersonalizado", () => {
  const p = (d: string, h: string) => calcularPeriodoPersonalizado(AHORA, d, h);

  it("rango válido: sin preset, personalizado, anterior de igual duración", () => {
    const r = p("2026-05-08", "2026-05-14");
    expect(r).toEqual({
      personalizado: true,
      desde: "2026-05-08",
      hasta: "2026-05-14",
      anteriorDesde: "2026-05-01",
      anteriorHasta: "2026-05-07",
      mesParcial: "2026-05",
    });
    expect(r.preset).toBeUndefined();
  });
  it("desde antes del mínimo se recorta", () => {
    expect(p("2020-01-01", "2025-06-10")).toMatchObject({
      desde: "2025-06-01",
      hasta: "2025-06-10",
    });
  });
  it("hasta después de ayer se recorta", () => {
    expect(p("2026-05-10", "2026-12-31")).toMatchObject({
      desde: "2026-05-10",
      hasta: "2026-05-14",
    });
  });
  it("ambas fuera por arriba: un día (ayer)", () => {
    expect(p("2027-01-01", "2027-02-01")).toMatchObject({
      desde: "2026-05-14",
      hasta: "2026-05-14",
    });
  });
  it("ambas fuera por abajo: un día (mínimo)", () => {
    expect(p("2020-01-01", "2020-02-01")).toMatchObject({
      desde: "2025-06-01",
      hasta: "2025-06-01",
    });
  });
  it("invertidas se ordenan", () => {
    expect(p("2026-05-14", "2026-05-08")).toMatchObject({
      desde: "2026-05-08",
      hasta: "2026-05-14",
    });
  });
  it("un solo día: anterior es el día previo", () => {
    expect(p("2026-05-10", "2026-05-10")).toMatchObject({
      desde: "2026-05-10",
      hasta: "2026-05-10",
      anteriorDesde: "2026-05-09",
      anteriorHasta: "2026-05-09",
    });
  });
  it("cruza el año", () => {
    expect(p("2025-12-30", "2026-01-02")).toMatchObject({
      anteriorDesde: "2025-12-26",
      anteriorHasta: "2025-12-29",
    });
  });
  it("cruza el mínimo: se recorta y el anterior queda antes del mínimo", () => {
    expect(p("2025-05-20", "2025-06-03")).toMatchObject({
      desde: "2025-06-01",
      hasta: "2025-06-03",
      anteriorDesde: "2025-05-29",
      anteriorHasta: "2025-05-31",
    });
  });
  it("anterior de igual duración y siempre válido para el contrato", () => {
    const casos: [string, string][] = [
      ["2026-05-01", "2026-05-14"],
      ["2025-06-01", "2026-05-14"],
      ["2026-05-14", "2026-05-01"],
      ["1999-01-01", "2100-01-01"],
      ["2026-02-28", "2026-03-01"],
    ];
    for (const [d, h] of casos) {
      const r = p(d, h);
      expect(PeriodoComparado.safeParse(r).success).toBe(true);
      const dias = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000;
      expect(dias(r.anteriorDesde, r.anteriorHasta)).toBe(dias(r.desde, r.hasta));
    }
  });
  it("fechas inválidas: nunca lanza, usa el preset por defecto", () => {
    expect(p("no-es-fecha", "2026-05-10")).toEqual(calcularPeriodoPreset(AHORA, "28d"));
    expect(p("2026-02-31", "2026-05-10")).toEqual(calcularPeriodoPreset(AHORA, "28d"));
  });
});

describe("resolverPeriodo", () => {
  it("sin selección: preset por defecto", () => {
    expect(resolverPeriodo(AHORA)).toEqual(calcularPeriodoPreset(AHORA, "28d"));
  });
  it("preset", () => {
    expect(resolverPeriodo(AHORA, { tipo: "preset", preset: "7d" })).toEqual(
      calcularPeriodoPreset(AHORA, "7d"),
    );
  });
  it("personalizado", () => {
    expect(
      resolverPeriodo(AHORA, { tipo: "personalizado", desde: "2026-05-14", hasta: "2026-05-08" }),
    ).toEqual(calcularPeriodoPersonalizado(AHORA, "2026-05-08", "2026-05-14"));
  });
});

function ga4Fila(fecha: string): Ga4FilaDiaria {
  return {
    fecha,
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
  };
}

const diasMayo = (desde: number, hasta: number) =>
  Array.from({ length: hasta - desde + 1 }, (_, i) =>
    ga4Fila(`2026-05-${String(desde + i).padStart(2, "0")}`),
  );

function ga4(extra: Partial<Ga4Snapshot> = {}): Ga4Snapshot {
  return {
    propiedadId: "properties/123",
    moneda: "EUR",
    zonaHoraria: "Europe/Madrid",
    desde: "2025-06-01",
    hasta: "2026-05-14",
    filas: diasMayo(1, 14),
    paginas: [
      { ruta: "/a", titulo: "A", vistas: 10, usuariosActivos: 5, tiempoInteraccionSeg: 50 },
    ],
    usuariosActivosTotales: 100,
    obtenidoEn: OBTENIDO,
    ...extra,
  } as Ga4Snapshot;
}

const EXACTOS = [
  { desde: "2026-05-08", hasta: "2026-05-14", usuariosActivos: 50, usuariosOrganicos: 40 },
  { desde: "2026-05-01", hasta: "2026-05-07", usuariosActivos: 45, usuariosOrganicos: 35 },
];

function meta(alcancePorRango: MetaAdsSnapshot["alcancePorRango"]): MetaAdsSnapshot {
  return {
    cuentaId: "1",
    moneda: "EUR",
    zonaHoraria: "Europe/Madrid",
    desde: "2025-06-01",
    hasta: "2026-05-14",
    filas: Array.from({ length: 14 }, (_, i) => ({
      fecha: `2026-05-${String(i + 1).padStart(2, "0")}`,
      campanaId: "1",
      campana: "A",
      objetivo: "OUTCOME_SALES",
      gasto: 10,
      impresiones: 100,
      alcance: 80,
      clicsEnlace: 2,
      compras: 1,
      valorCompras: 20,
      leads: 0,
      clics: 3,
      visitasPaginaDestino: 0,
      visitasPerfilInstagram: 0,
      resultados: 0,
      tipoResultado: "",
    })),
    alcancePorRango,
    campanas: [],
    alcancePorCampana: [],
    anunciosPorRango: [],
    anuncios: [],
    anunciosDiario: [],
    coberturaAnunciosDiario: null,
    obtenidoEn: OBTENIDO,
  } as MetaAdsSnapshot;
}

const ACT = { gsc: null, ga4: OBTENIDO, trends: null, geo: null, metaAds: OBTENIDO };
const base = {
  cliente: { nombre: "C", slug: "c" },
  ahora: AHORA,
  actualizacion: ACT,
  esDemo: false,
};
const RANGO_META = [
  { desde: "2026-05-08", hasta: "2026-05-14", alcance: 500 },
  { desde: "2026-05-01", hasta: "2026-05-07", alcance: 450 },
];

describe("construirTablero con selección personalizada", () => {
  const entradaPers = (extra = {}) => ({
    ...base,
    snapshots: { ga4: ga4({ usuariosPorRango: EXACTOS }), metaAds: meta(RANGO_META) },
    seleccion: { tipo: "personalizado" as const, desde: "2026-05-12", hasta: "2020-01-01" },
    ...extra,
  });

  it("periodo y limitesPeriodo correctos y valida contra el contrato", () => {
    const t = construirTablero(entradaPers());
    expect(TableroCliente.safeParse(t).success).toBe(true);
    expect(t.periodo.personalizado).toBe(true);
    expect(t.periodo.preset).toBeUndefined();
    expect(t.periodo).toMatchObject({ desde: "2025-06-01", hasta: "2026-05-12" });
    expect(t.limitesPeriodo).toEqual({ minimo: "2025-06-01", maximo: "2026-05-14" });
  });

  it("aproximado en usuarios, usuarios orgánicos y alcance (también en el Resumen)", () => {
    const t = construirTablero(
      entradaPers({
        seleccion: { tipo: "personalizado", desde: "2026-05-05", hasta: "2026-05-11" },
      }),
    );
    expect(t.trafico!.kpis.usuarios.aproximado).toBe(true);
    expect(t.anuncios!.kpis.alcance.aproximado).toBe(true);
    const kpis = (g: string) => t.resumen!.grupos.find((x) => x.clave === g)!.kpis;
    expect(kpis("trafico").find((k) => k.clave === "usuarios")!.aproximado).toBe(true);
    expect(kpis("trafico").find((k) => k.clave === "usuariosOrganicos")!.aproximado).toBe(true);
    expect(kpis("anuncios").find((k) => k.clave === "alcance")!.aproximado).toBe(true);
    // los KPI sumables no se marcan
    expect(t.trafico!.kpis.sesiones.aproximado).toBeUndefined();
  });

  it("páginas GA4: [] si rangoPaginas no coincide con el rango personalizado", () => {
    const rangoPaginas = { desde: "2026-05-08", hasta: "2026-05-14" };
    const distinto = construirTablero(
      entradaPers({
        snapshots: { ga4: ga4({ rangoPaginas }) },
        seleccion: { tipo: "personalizado", desde: "2026-05-09", hasta: "2026-05-14" },
      }),
    );
    expect(distinto.trafico!.paginas).toEqual([]);
    const igual = construirTablero(
      entradaPers({
        snapshots: { ga4: ga4({ rangoPaginas }) },
        seleccion: { tipo: "personalizado", desde: "2026-05-08", hasta: "2026-05-14" },
      }),
    );
    expect(igual.trafico!.paginas).toHaveLength(1);
  });
});

describe("construirTablero con preset y exactos: sin aproximado", () => {
  it("7d con totales exactos de ambos periodos", () => {
    const t = construirTablero({
      ...base,
      snapshots: { ga4: ga4({ usuariosPorRango: EXACTOS }), metaAds: meta(RANGO_META) },
      seleccion: { tipo: "preset", preset: "7d" },
    });
    expect("aproximado" in t.trafico!.kpis.usuarios).toBe(false);
    expect("aproximado" in t.anuncios!.kpis.alcance).toBe(false);
    for (const k of t.resumen!.grupos.flatMap((x) => x.kpis)) {
      expect(k.aproximado).toBeUndefined();
    }
  });
  it("sin exacto del periodo anterior: aproximado aunque el actual sea exacto", () => {
    const t = construirTablero({
      ...base,
      snapshots: {
        ga4: ga4({ usuariosPorRango: [EXACTOS[0]!] }),
        metaAds: meta([RANGO_META[0]!]),
      },
      seleccion: { tipo: "preset", preset: "7d" },
    });
    expect(t.trafico!.kpis.usuarios.aproximado).toBe(true);
    expect(t.anuncios!.kpis.alcance.aproximado).toBe(true);
  });
  it("`preset` heredado sigue funcionando y `seleccion` tiene prioridad", () => {
    const sola = construirTablero({ ...base, snapshots: {}, preset: "7d" });
    expect(sola.periodo.preset).toBe("7d");
    const prio = construirTablero({
      ...base,
      snapshots: {},
      preset: "7d",
      seleccion: { tipo: "preset", preset: "90d" },
    });
    expect(prio.periodo.preset).toBe("90d");
  });
});
