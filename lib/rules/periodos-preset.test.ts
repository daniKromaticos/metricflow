import { describe, expect, it } from "vitest";
import { PeriodoComparado, PresetPeriodo } from "@/lib/contracts";
import { calcularPeriodo, calcularPeriodoPreset, periodosDeTodosLosPresets } from "./periodos";

// Mediodía UTC = mismo día en Caracas (UTC−4).
const en = (dia: string) => new Date(`${dia}T12:00:00Z`);

describe("calcularPeriodoPreset: 7d / 28d / 90d", () => {
  it.each([
    ["7d", 7],
    ["28d", 28],
    ["90d", 90],
  ] as const)("%s coincide con calcularPeriodo y lleva el preset", (preset, dias) => {
    const ahora = en("2026-05-15");
    expect(calcularPeriodoPreset(ahora, preset)).toEqual({
      ...calcularPeriodo(ahora, dias),
      preset,
    });
  });
});

describe("calcularPeriodoPreset: este_mes", () => {
  it("a mitad de mes: del día 1 a ayer; anterior = los mismos días del mes previo", () => {
    expect(calcularPeriodoPreset(en("2026-05-15"), "este_mes")).toEqual({
      preset: "este_mes",
      desde: "2026-05-01",
      hasta: "2026-05-14",
      anteriorDesde: "2026-04-01",
      anteriorHasta: "2026-04-14",
      mesParcial: "2026-05",
    });
  });

  it("hoy es día 1: es el mes anterior completo hasta ayer; mesParcial es el mes de hoy", () => {
    const p = calcularPeriodoPreset(en("2026-05-01"), "este_mes");
    expect(p).toMatchObject({
      desde: "2026-04-01",
      hasta: "2026-04-30",
      anteriorDesde: "2026-03-01",
      anteriorHasta: "2026-03-30",
      mesParcial: "2026-05",
    });
  });

  it("hoy es día 2: un solo día (el 1) y su anterior de un día", () => {
    const p = calcularPeriodoPreset(en("2026-05-02"), "este_mes");
    expect(p).toMatchObject({
      desde: "2026-05-01",
      hasta: "2026-05-01",
      anteriorDesde: "2026-04-01",
      anteriorHasta: "2026-04-01",
    });
  });

  it("recorte 31 → 30: ayer es 31 y el mes previo solo llega a 30", () => {
    const p = calcularPeriodoPreset(en("2026-08-01"), "este_mes"); // ayer = 31 jul; previo = jun (30)
    expect(p).toMatchObject({
      desde: "2026-07-01",
      hasta: "2026-07-31",
      anteriorDesde: "2026-06-01",
      anteriorHasta: "2026-06-30",
    });
  });

  it("febrero: ayer 30 de marzo, el anterior se recorta a 28 (año no bisiesto)", () => {
    const p = calcularPeriodoPreset(en("2026-03-31"), "este_mes");
    expect(p).toMatchObject({
      desde: "2026-03-01",
      hasta: "2026-03-30",
      anteriorDesde: "2026-02-01",
      anteriorHasta: "2026-02-28",
    });
  });

  it("febrero bisiesto: el anterior se recorta a 29", () => {
    const p = calcularPeriodoPreset(en("2028-03-31"), "este_mes");
    expect(p).toMatchObject({ anteriorDesde: "2028-02-01", anteriorHasta: "2028-02-29" });
  });

  it("cambio de año: enero compara con diciembre", () => {
    expect(calcularPeriodoPreset(en("2027-01-11"), "este_mes")).toMatchObject({
      desde: "2027-01-01",
      hasta: "2027-01-10",
      anteriorDesde: "2026-12-01",
      anteriorHasta: "2026-12-10",
    });
    // 1 de enero: ayer es 31 de diciembre → diciembre completo contra noviembre (30 días).
    expect(calcularPeriodoPreset(en("2027-01-01"), "este_mes")).toMatchObject({
      desde: "2026-12-01",
      hasta: "2026-12-31",
      anteriorDesde: "2026-11-01",
      anteriorHasta: "2026-11-30",
      mesParcial: "2027-01",
    });
  });

  it("usa «hoy» de la zona: 01:00 UTC del 1 de mayo aún es 30 de abril en Caracas", () => {
    const p = calcularPeriodoPreset(new Date("2026-05-01T01:00:00Z"), "este_mes");
    expect(p).toMatchObject({ desde: "2026-04-01", hasta: "2026-04-29", mesParcial: "2026-04" });
  });
});

describe("calcularPeriodoPreset: mes_pasado", () => {
  it("el mes completo anterior al de ayer y el mes completo previo", () => {
    expect(calcularPeriodoPreset(en("2026-05-15"), "mes_pasado")).toEqual({
      preset: "mes_pasado",
      desde: "2026-04-01",
      hasta: "2026-04-30",
      anteriorDesde: "2026-03-01",
      anteriorHasta: "2026-03-31",
      mesParcial: "2026-05",
    });
  });

  it("hoy es día 1: el «mes pasado» es el anterior al mes de ayer", () => {
    expect(calcularPeriodoPreset(en("2026-05-01"), "mes_pasado")).toMatchObject({
      desde: "2026-03-01",
      hasta: "2026-03-31",
      anteriorDesde: "2026-02-01",
      anteriorHasta: "2026-02-28",
    });
  });

  it("febrero bisiesto completo y cambio de año", () => {
    expect(calcularPeriodoPreset(en("2028-03-10"), "mes_pasado")).toMatchObject({
      desde: "2028-02-01",
      hasta: "2028-02-29",
      anteriorDesde: "2028-01-01",
      anteriorHasta: "2028-01-31",
    });
    expect(calcularPeriodoPreset(en("2027-01-10"), "mes_pasado")).toMatchObject({
      desde: "2026-12-01",
      hasta: "2026-12-31",
      anteriorDesde: "2026-11-01",
      anteriorHasta: "2026-11-30",
    });
  });
});

describe("periodosDeTodosLosPresets", () => {
  it("devuelve todos los presets en el orden del contrato, todos válidos y terminando antes de hoy", () => {
    const lista = periodosDeTodosLosPresets(en("2026-05-01"));
    expect(lista.map((x) => x.preset)).toEqual(PresetPeriodo.options);
    for (const { preset, periodo } of lista) {
      expect(periodo.preset).toBe(preset);
      expect(PeriodoComparado.safeParse(periodo).success).toBe(true);
      expect(periodo.hasta <= "2026-04-30").toBe(true);
    }
  });

  it("los presets de mes son válidos todos los días de un año bisiesto (anterior < actual)", () => {
    for (let d = Date.UTC(2028, 0, 1); d <= Date.UTC(2028, 11, 31); d += 86_400_000) {
      for (const { periodo } of periodosDeTodosLosPresets(new Date(d + 12 * 3_600_000))) {
        expect(PeriodoComparado.safeParse(periodo).success).toBe(true);
      }
    }
  });
});
