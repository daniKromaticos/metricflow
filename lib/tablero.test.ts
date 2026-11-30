import { describe, expect, it } from "vitest";
import {
  anunciosEjemplo,
  tableroConAnuncios,
} from "@/components/tablero/__fixtures__/anuncios-ejemplo";
import { SECCIONES_TABLERO, type SeccionTablero, TableroCliente } from "@/lib/contracts";
import type { Usuario } from "@/lib/dal";
import { calcularPeriodo } from "@/lib/rules/periodos";
import { momentoDelTablero, rangoDelTablero, recortarTablero, tableroDesdeDemo } from "./tablero";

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
    expect(tablero.resumen!.kpis.clicsOrganicos.valor).toBeGreaterThan(0);
    expect(tablero.resumen!.kpis.clicsOrganicos.anterior).not.toBeNull();
    expect(tablero.resumen!.evolucion.length).toBeGreaterThan(0);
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

describe("recortarTablero", () => {
  const CLIENTE = "0b7e1c2d-3f4a-4b5c-9d6e-7f8a9b0c1d2e";
  const cliente = (secciones: SeccionTablero[]): Usuario => ({
    id: "6f1c2d3e-4a5b-4c6d-8e7f-90a1b2c3d4e5",
    email: "maria@beco.com",
    rol: "cliente",
    clienteId: CLIENTE,
    secciones,
  });
  const demo = () =>
    tableroDesdeDemo({ cliente: { nombre: "B", slug: "b" }, escenario: "beco", ahora });

  it("la agencia ve el tablero completo", async () => {
    const tablero = await demo();
    const admin: Usuario = {
      id: "u1",
      email: "ana@agencia.com",
      rol: "admin",
      clienteId: null,
      secciones: [...SECCIONES_TABLERO],
    };
    expect(recortarTablero(tablero, admin)).toBe(tablero);
  }, 20_000);

  it("un cliente solo recibe sus secciones; el resto sale null, también su fecha", async () => {
    const recortado = recortarTablero(await demo(), cliente(["trafico"]));
    expect(recortado.trafico).not.toBeNull();
    expect(recortado.resumen).toBeNull();
    expect(recortado.seo).toBeNull();
    expect(recortado.tendencias).toBeNull();
    expect(recortado.geo).toBeNull();
    expect(recortado.anuncios).toBeNull();
    expect(recortado.actualizacion.ga4).not.toBeNull();
    expect(recortado.actualizacion.gsc).toBeNull();
    expect(recortado.actualizacion.trends).toBeNull();
    expect(recortado.actualizacion.geo).toBeNull();
    expect(TableroCliente.safeParse(recortado).success).toBe(true);
  }, 20_000);

  it("un cliente con Anuncios recibe las campañas sin presupuesto; la agencia sí lo ve", () => {
    const conPresupuesto = anunciosEjemplo.campanas.filter((c) => c.presupuesto !== null);
    expect(conPresupuesto.length).toBeGreaterThan(0);

    const recortado = recortarTablero(tableroConAnuncios, cliente(["anuncios"]));
    expect(recortado.anuncios).not.toBeNull();
    expect(recortado.anuncios!.presupuestoVisible).toBe(false);
    expect(recortado.anuncios!.campanas).toHaveLength(anunciosEjemplo.campanas.length);
    expect(recortado.anuncios!.campanas.every((c) => c.presupuesto === null)).toBe(true);
    // El resto de cifras llega intacto.
    expect(recortado.anuncios!.campanas.map((c) => c.gasto)).toEqual(
      anunciosEjemplo.campanas.map((c) => c.gasto),
    );
    expect(TableroCliente.safeParse(recortado).success).toBe(true);

    const admin: Usuario = {
      id: "u1",
      email: "ana@agencia.com",
      rol: "admin",
      clienteId: null,
      secciones: [...SECCIONES_TABLERO],
    };
    expect(recortarTablero(tableroConAnuncios, admin).anuncios).toBe(tableroConAnuncios.anuncios);
  });

  it("con Resumen conserva las fechas de las fuentes que usa el Resumen", async () => {
    const recortado = recortarTablero(await demo(), cliente(["resumen"]));
    expect(recortado.resumen).not.toBeNull();
    expect(recortado.seo).toBeNull();
    expect(recortado.actualizacion.gsc).not.toBeNull();
    expect(recortado.actualizacion.trends).toBeNull();
  }, 20_000);
});
