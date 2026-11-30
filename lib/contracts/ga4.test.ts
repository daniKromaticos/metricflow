import { describe, expect, it } from "vitest";
import { Ga4Consulta, Ga4FilaDiaria, Ga4PropiedadId, Ga4Snapshot } from "./ga4";

const fila = {
  fecha: "2026-11-20",
  canal: "Organic Search",
  campana: "(organic)",
  sesiones: 120,
  usuariosActivos: 95,
  usuariosNuevos: 40,
  sesionesConInteraccion: 80,
  eventosClave: 6,
  transacciones: 3,
  ingresos: 249.9,
  tiempoInteraccionSeg: 5400,
  vistasProducto: 0,
  agregadosCarrito: 40,
  agregadosFavoritos: 0,
  iniciosCheckout: 9,
};

const snapshot = {
  propiedadId: "123456789",
  moneda: "EUR",
  zonaHoraria: "Europe/Madrid",
  desde: "2026-11-20",
  hasta: "2026-11-26",
  filas: [fila],
  paginas: [
    { ruta: "/", titulo: "Inicio", vistas: 300, usuariosActivos: 90, tiempoInteraccionSeg: 2000 },
  ],
  usuariosActivosTotales: 95,
  obtenidoEn: "2026-11-26T10:00:00Z",
};

describe("contrato GA4", () => {
  it("acepta un snapshot válido", () => {
    expect(Ga4Snapshot.parse(snapshot)).toEqual(snapshot);
  });

  it.each([["properties/123"], ["abc"], [""], ["1".repeat(21)]])(
    "rechaza IDs de propiedad inválidos (%s)",
    (id) => {
      expect(Ga4PropiedadId.safeParse(id).success).toBe(false);
    },
  );

  it.each([
    [{ sesiones: -1 }],
    [{ sesiones: 1.5 }],
    [{ ingresos: Number.NaN }],
    [{ ingresos: Number.POSITIVE_INFINITY }],
    [{ fecha: "20/11/2026" }],
    [{ canal: "" }],
  ])("rechaza filas con datos imposibles (%o)", (cambio) => {
    expect(Ga4FilaDiaria.safeParse({ ...fila, ...cambio }).success).toBe(false);
  });

  it("acepta ingresos negativos (reembolsos de GA4)", () => {
    expect(Ga4FilaDiaria.safeParse({ ...fila, ingresos: -35.5 }).success).toBe(true);
  });

  it("acepta eventos clave decimales (GA4 permite ponderarlos)", () => {
    expect(Ga4FilaDiaria.safeParse({ ...fila, eventosClave: 2.5 }).success).toBe(true);
  });

  it("rechaza rangos invertidos y filas fuera del rango", () => {
    expect(Ga4Snapshot.safeParse({ ...snapshot, desde: "2026-11-27" }).success).toBe(false);
    expect(
      Ga4Snapshot.safeParse({ ...snapshot, filas: [{ ...fila, fecha: "2026-11-01" }] }).success,
    ).toBe(false);
    expect(
      Ga4Consulta.safeParse({ propiedadId: "1", desde: "2026-11-02", hasta: "2026-11-01" }).success,
    ).toBe(false);
  });

  it("rechaza filas repetidas para la misma fecha, canal y campaña", () => {
    expect(Ga4Snapshot.safeParse({ ...snapshot, filas: [fila, { ...fila }] }).success).toBe(false);
    expect(
      Ga4Snapshot.safeParse({ ...snapshot, filas: [fila, { ...fila, campana: "otra" }] }).success,
    ).toBe(true);
  });

  it("exige moneda ISO 4217", () => {
    expect(Ga4Snapshot.safeParse({ ...snapshot, moneda: "eur" }).success).toBe(false);
  });
});
