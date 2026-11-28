import { describe, expect, it } from "vitest";
import { crearKpi, ctr, kpiVacio, posicionPonderada, variacion } from "./kpi";

describe("variacion", () => {
  it("calcula (valor - anterior) / anterior", () => {
    expect(variacion(150, 100)).toBeCloseTo(0.5);
    expect(variacion(50, 100)).toBeCloseTo(-0.5);
  });
  it("es null con anterior null o 0", () => {
    expect(variacion(10, null)).toBeNull();
    expect(variacion(10, 0)).toBeNull();
  });
});

describe("ctr", () => {
  it("es 0 con 0 impresiones", () => {
    expect(ctr(0, 0)).toBe(0);
    expect(ctr(5, 0)).toBe(0);
  });
  it("divide clics entre impresiones", () => {
    expect(ctr(5, 100)).toBeCloseTo(0.05);
  });
});

describe("posicionPonderada", () => {
  it("pondera por impresiones", () => {
    const p = posicionPonderada([
      { posicion: 2, impresiones: 900 },
      { posicion: 12, impresiones: 100 },
    ]);
    expect(p).toBeCloseTo(3);
  });
  it("usa la media simple si todas las impresiones son 0", () => {
    expect(
      posicionPonderada([
        { posicion: 2, impresiones: 0 },
        { posicion: 4, impresiones: 0 },
      ]),
    ).toBe(3);
  });
  it("es null sin elementos", () => {
    expect(posicionPonderada([])).toBeNull();
  });
});

describe("Kpi", () => {
  it("kpiVacio no tiene anterior ni variación", () => {
    const k = kpiVacio("X", "entero");
    expect(k).toMatchObject({ valor: 0, anterior: null, variacion: null });
  });
  it("conserva mejorSiBaja", () => {
    expect(crearKpi("Pos", 5, 8, "posicion", true).mejorSiBaja).toBe(true);
  });
});
