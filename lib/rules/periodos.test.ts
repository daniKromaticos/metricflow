import { describe, expect, it } from "vitest";
import { calcularPeriodo, ultimosMeses } from "./periodos";

describe("calcularPeriodo", () => {
  it("termina ayer y el anterior es contiguo", () => {
    const p = calcularPeriodo(new Date("2026-05-15T12:00:00Z"));
    expect(p).toEqual({
      desde: "2026-04-17",
      hasta: "2026-05-14",
      anteriorDesde: "2026-03-20",
      anteriorHasta: "2026-04-16",
      mesParcial: "2026-05",
    });
  });

  it("a las 00:30 UTC sigue contando ayer (UTC)", () => {
    const p = calcularPeriodo(new Date("2026-05-15T00:30:00Z"), 7);
    expect(p.hasta).toBe("2026-05-14");
    expect(p.desde).toBe("2026-05-08");
  });

  it("cruza fin de mes y el mes parcial es el de ahora", () => {
    const p = calcularPeriodo(new Date("2026-03-01T10:00:00Z"), 7);
    expect(p.hasta).toBe("2026-02-28");
    expect(p.desde).toBe("2026-02-22");
    expect(p.mesParcial).toBe("2026-03");
  });

  it("año bisiesto incluye el 29 de febrero", () => {
    const p = calcularPeriodo(new Date("2028-03-01T10:00:00Z"), 2);
    expect(p.hasta).toBe("2028-02-29");
    expect(p.desde).toBe("2028-02-28");
    expect(p.anteriorHasta).toBe("2028-02-27");
  });

  it("cruza fin de año", () => {
    const p = calcularPeriodo(new Date("2026-01-02T10:00:00Z"), 3);
    expect(p.hasta).toBe("2026-01-01");
    expect(p.desde).toBe("2025-12-30");
  });

  it("rechaza duraciones inválidas", () => {
    expect(() => calcularPeriodo(new Date(), 0)).toThrow();
    expect(() => calcularPeriodo(new Date(), 1.5)).toThrow();
  });
});

describe("ultimosMeses", () => {
  it("devuelve 12 meses terminando en el actual", () => {
    const m = ultimosMeses(new Date("2026-02-10T00:00:00Z"));
    expect(m).toHaveLength(12);
    expect(m[0]).toBe("2025-03");
    expect(m[11]).toBe("2026-02");
  });
});
