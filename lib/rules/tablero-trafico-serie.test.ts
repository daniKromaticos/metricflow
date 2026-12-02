import { describe, expect, it } from "vitest";
import type { Ga4FilaDiaria, Ga4Snapshot, PeriodoComparado } from "@/lib/contracts";
import { MAX_DIAS_SERIE_DIARIA } from "@/lib/contracts";
import { seriePeriodo } from "./kpi";
import { resolverPeriodo } from "./periodos";
import { construirTrafico } from "./tablero-trafico";

// ahora = 2026-05-15 → 28d: 2026-04-17..2026-05-14.
const AHORA = new Date("2026-05-15T12:00:00Z");

function fila(p: Partial<Ga4FilaDiaria>): Ga4FilaDiaria {
  return {
    fecha: "2026-05-10",
    canal: "Direct",
    campana: "(direct)",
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
  };
}

function snap(filas: Ga4FilaDiaria[], desde = "2025-01-01"): Ga4Snapshot {
  return {
    propiedadId: "properties/1",
    moneda: "EUR",
    zonaHoraria: "Europe/Madrid",
    desde,
    hasta: "2026-05-14",
    filas,
    paginas: [],
    usuariosActivosTotales: 100,
    obtenidoEn: "2026-05-15T11:00:00.000Z",
  } as Ga4Snapshot;
}

const serieDe = (t: ReturnType<typeof construirTrafico>, clave: string) =>
  t.evolucion.find((e) => e.clave === clave)!;

describe("construirTrafico: evolución dentro del periodo", () => {
  it("28d: 28 puntos diarios dentro del periodo (no meses)", () => {
    const periodo = resolverPeriodo(AHORA, { tipo: "preset", preset: "28d" });
    const t = construirTrafico(snap([fila({ fecha: "2026-04-20" })]), periodo);
    for (const s of t.evolucion) {
      expect(s.granularidad).toBe("dia");
      expect(s.puntos).toHaveLength(28);
      expect(s.puntos[0]!.x).toBe("2026-04-17");
      expect(s.puntos[27]!.x).toBe("2026-05-14");
      expect(s.parcial).toBeUndefined();
    }
    expect(t.evolucion.map((s) => s.clave)).toEqual([
      "sesiones",
      "sesionesOrganicas",
      "conversiones",
      "ingresos",
    ]);
  });

  it("7d: 7 puntos; días sin filas valen 0", () => {
    const periodo = resolverPeriodo(AHORA, { tipo: "preset", preset: "7d" });
    const t = construirTrafico(snap([fila({ fecha: "2026-05-10", sesiones: 7 })]), periodo);
    const ses = serieDe(t, "sesiones");
    expect(ses.puntos).toHaveLength(7);
    expect(ses.puntos.find((p) => p.x === "2026-05-10")!.valor).toBe(7);
    expect(ses.puntos.find((p) => p.x === "2026-05-09")!.valor).toBe(0);
  });

  it("suma correcta de sesiones orgánicas, conversiones e ingresos por día", () => {
    const periodo = resolverPeriodo(AHORA, { tipo: "preset", preset: "7d" });
    const filas = [
      fila({
        fecha: "2026-05-10",
        canal: "Organic Search",
        sesiones: 5,
        eventosClave: 2,
        ingresos: 30,
      }),
      fila({ fecha: "2026-05-10", canal: "Direct", sesiones: 3, eventosClave: 1.5, ingresos: 20 }),
      fila({ fecha: "2026-05-01", sesiones: 99 }), // fuera del periodo
    ];
    const t = construirTrafico(snap(filas), periodo);
    const en = (clave: string) => serieDe(t, clave).puntos.find((p) => p.x === "2026-05-10")!.valor;
    expect(en("sesiones")).toBe(8);
    expect(en("sesionesOrganicas")).toBe(5);
    expect(en("conversiones")).toBe(3.5);
    expect(en("ingresos")).toBe(50);
    expect(serieDe(t, "conversiones").formato).toBe("decimal");
    expect(serieDe(t, "ingresos").formato).toBe("moneda");
    const total = serieDe(t, "sesiones").puntos.reduce((a, p) => a + p.valor, 0);
    expect(total).toBe(8);
  });

  it("omite los días anteriores a ga4.desde (sin cobertura)", () => {
    const periodo = resolverPeriodo(AHORA, { tipo: "preset", preset: "7d" }); // 05-08..05-14
    const t = construirTrafico(snap([], "2026-05-12"), periodo);
    expect(serieDe(t, "sesiones").puntos.map((p) => p.x)).toEqual([
      "2026-05-12",
      "2026-05-13",
      "2026-05-14",
    ]);
  });

  it("omite los días posteriores al final del histórico (sin caída falsa a 0)", () => {
    const periodo = resolverPeriodo(AHORA, { tipo: "preset", preset: "7d" }); // 05-08..05-14
    const s = snap([fila({ fecha: "2026-05-09", sesiones: 3 })]);
    const t = construirTrafico({ ...s, hasta: "2026-05-10" }, periodo);
    expect(serieDe(t, "sesiones").puntos).toEqual([
      { x: "2026-05-08", valor: 0 },
      { x: "2026-05-09", valor: 3 },
      { x: "2026-05-10", valor: 0 },
    ]);
  });

  it("mensual: omite el mes en que la cobertura empieza a mitad", () => {
    const periodo = resolverPeriodo(AHORA, {
      tipo: "personalizado",
      desde: "2026-01-01",
      hasta: "2026-04-30",
    });
    const t = construirTrafico(
      snap([fila({ fecha: "2026-02-20", sesiones: 7 })], "2026-02-15"),
      periodo,
    );
    expect(serieDe(t, "sesiones").puntos.map((p) => p.x)).toEqual(["2026-03", "2026-04"]);
  });

  it("periodo íntegro sin cobertura: serie vacía", () => {
    const periodo = resolverPeriodo(AHORA, { tipo: "preset", preset: "7d" });
    const t = construirTrafico(snap([], "2026-06-01"), periodo);
    expect(serieDe(t, "sesiones").puntos).toEqual([]);
  });

  it("personalizado > 92 días: mensual, solo días del periodo y parcial en el último mes", () => {
    const periodo = resolverPeriodo(AHORA, {
      tipo: "personalizado",
      desde: "2026-01-15",
      hasta: "2026-05-10",
    });
    const filas = [
      fila({ fecha: "2026-01-10", sesiones: 1000 }), // antes del periodo
      fila({ fecha: "2026-01-20", sesiones: 5, ingresos: 10 }),
      fila({ fecha: "2026-02-03", sesiones: 6, ingresos: 20 }),
      fila({ fecha: "2026-02-04", sesiones: 4, ingresos: 5 }),
      fila({ fecha: "2026-05-10", sesiones: 9 }),
      fila({ fecha: "2026-05-12", sesiones: 1000 }), // después del periodo
    ];
    const t = construirTrafico(snap(filas), periodo);
    const ses = serieDe(t, "sesiones");
    expect(ses.granularidad).toBe("mes");
    expect(ses.puntos).toEqual([
      { x: "2026-01", valor: 5 },
      { x: "2026-02", valor: 10 },
      { x: "2026-03", valor: 0 },
      { x: "2026-04", valor: 0 },
      { x: "2026-05", valor: 9 },
    ]);
    expect(ses.parcial).toBe("2026-05");
    expect(serieDe(t, "ingresos").puntos[1]).toEqual({ x: "2026-02", valor: 25 });
  });

  it("personalizado largo que termina en fin de mes: sin parcial; omite meses sin cobertura", () => {
    const periodo = resolverPeriodo(AHORA, {
      tipo: "personalizado",
      desde: "2026-01-01",
      hasta: "2026-04-30",
    });
    const t = construirTrafico(
      snap([fila({ fecha: "2026-03-05", sesiones: 4 })], "2026-03-01"),
      periodo,
    );
    const ses = serieDe(t, "sesiones");
    expect(ses.puntos.map((p) => p.x)).toEqual(["2026-03", "2026-04"]);
    expect(ses.parcial).toBeUndefined();
  });
});

describe("seriePeriodo: límites", () => {
  const periodo = (desde: string, hasta: string) =>
    ({ desde, hasta }) as Pick<PeriodoComparado, "desde" | "hasta">;
  const valor = (m: { sesiones?: number }[]) => m.length;

  it(`exactamente ${MAX_DIAS_SERIE_DIARIA} días es diario; ${MAX_DIAS_SERIE_DIARIA + 1} es mensual`, () => {
    const p92 = periodo("2026-02-01", "2026-05-03");
    const p93 = periodo("2026-02-01", "2026-05-04");
    const a = seriePeriodo(
      "k",
      "K",
      "entero",
      [] as { fecha: string }[],
      p92.desde,
      p92.hasta,
      { desde: "2020-01-01", hasta: "2099-12-31" },
      () => 0,
    );
    const b = seriePeriodo(
      "k",
      "K",
      "entero",
      [] as { fecha: string }[],
      p93.desde,
      p93.hasta,
      { desde: "2020-01-01", hasta: "2099-12-31" },
      () => 0,
    );
    expect(a.granularidad).toBe("dia");
    expect(a.puntos).toHaveLength(MAX_DIAS_SERIE_DIARIA);
    expect(b.granularidad).toBe("mes");
    expect(valor([])).toBe(0);
  });

  it("es determinística y no muta la entrada", () => {
    const items = [{ fecha: "2026-05-02" }, { fecha: "2026-05-03" }];
    const copia = structuredClone(items);
    const f = () =>
      seriePeriodo(
        "k",
        "K",
        "entero",
        items,
        "2026-05-01",
        "2026-05-05",
        { desde: "2026-05-01", hasta: "2026-05-31" },
        (m) => m.length,
      );
    expect(f()).toEqual(f());
    expect(items).toEqual(copia);
  });
});
