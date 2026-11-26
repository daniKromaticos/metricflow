import { describe, expect, it } from "vitest";
import { TableroCliente } from "@/lib/contracts";
import { tableroEjemplo } from "./__fixtures__/tablero-ejemplo";
import {
  formatearDiferenciaPosicion,
  formatearDuracion,
  formatearEntero,
  formatearFechaHora,
  formatearMes,
  formatearPais,
  formatearPorcentaje,
  formatearPosicion,
  formatearRango,
  formatearValor,
  formatearVariacion,
  rutaDeUrl,
} from "./formato";

const sinNbsp = (s: string) => s.replace(/[  ]/g, " ");

describe("fixture del tablero", () => {
  it("cumple el contrato TableroCliente", () => {
    const resultado = TableroCliente.safeParse(tableroEjemplo);
    expect(resultado.error?.issues ?? []).toEqual([]);
    expect(tableroEjemplo.esDemo).toBe(true);
  });
});

describe("formato", () => {
  it("números con separadores es-AR", () => {
    expect(formatearEntero(12345)).toBe("12.345");
    expect(sinNbsp(formatearPorcentaje(0.0451))).toBe("4,5%");
  });

  it("variación con signo", () => {
    expect(sinNbsp(formatearVariacion(0.124))).toBe("+12,4%");
    expect(sinNbsp(formatearVariacion(-0.05))).toBe("-5%");
  });

  it("posición con un decimal y diferencia con signo", () => {
    expect(formatearPosicion(7)).toBe("7,0");
    expect(formatearDiferenciaPosicion(-1.2)).toBe("−1,2");
    expect(formatearDiferenciaPosicion(0.6)).toBe("+0,6");
  });

  it("duración legible", () => {
    expect(formatearDuracion(134)).toBe("2 min 14 s");
    expect(formatearDuracion(45)).toBe("45 s");
    expect(formatearDuracion(3720)).toBe("1 h 2 min");
  });

  it("moneda con el código de la sección", () => {
    expect(sinNbsp(formatearValor(1500, "moneda", "ARS"))).toContain("1.500");
  });

  it("meses y rangos", () => {
    expect(formatearMes("2026-11")).toBe("nov 2026");
    expect(formatearRango("2026-10-01", "2026-10-28")).toBe("1 oct – 28 oct 2026");
    expect(formatearRango("2025-12-20", "2026-01-10")).toBe("20 dic 2025 – 10 ene 2026");
  });

  it("fecha y hora en hora de Buenos Aires", () => {
    expect(formatearFechaHora("2026-11-26T09:15:00.000Z")).toBe("26 nov 2026, 06:15");
  });

  it("países alfa-3 a nombre", () => {
    expect(formatearPais("arg")).toBe("Argentina");
    expect(formatearPais("esp")).toBe("España");
    expect(formatearPais("xyz")).toBe("XYZ");
  });

  it("ruta corta de una URL", () => {
    expect(rutaDeUrl("https://www.beco.example/cafes/etiopia")).toBe("/cafes/etiopia");
    expect(rutaDeUrl("https://www.beco.example/")).toBe("www.beco.example");
  });
});
