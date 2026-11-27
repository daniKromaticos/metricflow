import { describe, expect, it } from "vitest";
import { TableroCliente } from "@/lib/contracts";
import { calcularPeriodo } from "@/lib/rules/periodos";
import { momentoDelTablero, rangoDelTablero, tableroDesdeDemo } from "./tablero";

const ahora = new Date("2026-11-26T12:00:00Z");

describe("rangoDelTablero", () => {
  it("cubre los 12 meses de las series y el periodo anterior, y termina ayer", () => {
    const rango = rangoDelTablero(ahora);
    const periodo = calcularPeriodo(ahora);
    expect(rango.hasta).toBe("2026-11-25");
    expect(rango.desde).toBe("2025-12-01");
    expect(rango.desde <= periodo.anteriorDesde).toBe(true);
  });
});

describe("tableroDesdeDemo", () => {
  it("produce un tablero completo, válido y marcado como demo", async () => {
    const tablero = await tableroDesdeDemo({
      cliente: { nombre: "BECO (demo)", slug: "beco-demo" },
      escenario: "beco",
      ahora,
    });

    expect(TableroCliente.safeParse(tablero).success).toBe(true);
    expect(tablero.esDemo).toBe(true);
    expect(tablero.seo).not.toBeNull();
    expect(tablero.trafico).not.toBeNull();
    expect(tablero.tendencias).not.toBeNull();
    expect(tablero.geo).not.toBeNull();
    expect(tablero.resumen.kpis.clicsOrganicos.valor).toBeGreaterThan(0);
    expect(tablero.resumen.kpis.clicsOrganicos.anterior).not.toBeNull();
    expect(tablero.resumen.evolucion.length).toBeGreaterThan(0);
  }, 20_000);

  it("es determinista: el mismo día da el mismo tablero", async () => {
    const entrada = { cliente: { nombre: "B", slug: "b" }, escenario: "beco", ahora };
    const [a, b] = await Promise.all([tableroDesdeDemo(entrada), tableroDesdeDemo(entrada)]);
    expect(a).toEqual(b);
  }, 20_000);
});

describe("momentoDelTablero", () => {
  const ahora = new Date("2026-11-27T12:00:00Z");

  it("sin fuentes reales usa ahora", () => {
    expect(momentoDelTablero([undefined, undefined], ahora)).toEqual(ahora);
  });

  it("usa la sincronización más antigua de las fuentes", () => {
    expect(
      momentoDelTablero(["2026-11-27T09:00:00.000Z", "2026-11-25T18:30:00.000Z"], ahora),
    ).toEqual(new Date("2026-11-25T18:30:00.000Z"));
    expect(momentoDelTablero([undefined, "2026-11-26T10:00:00.000Z"], ahora)).toEqual(
      new Date("2026-11-26T10:00:00.000Z"),
    );
  });
});
