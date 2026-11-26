import { describe, expect, it } from "vitest";
import { GeoSnapshot } from "./geo";
import { GscSnapshot } from "./search-console";
import { TrendsSnapshot } from "./trends";

const gsc = {
  sitio: "sc-domain:beco.example",
  desde: "2026-11-01",
  hasta: "2026-11-02",
  totalesDiarios: [{ fecha: "2026-11-01", clics: 10, impresiones: 200, posicion: 8.4 }],
  filas: [
    {
      fecha: "2026-11-01",
      consulta: "café de especialidad",
      pagina: "https://beco.example/cafe",
      pais: "prt",
      dispositivo: "MOBILE" as const,
      clics: 4,
      impresiones: 60,
      posicion: 5.2,
    },
  ],
  obtenidoEn: "2026-11-02T10:00:00Z",
};

describe("contrato Search Console", () => {
  it("acepta un snapshot válido", () => {
    expect(GscSnapshot.safeParse(gsc).success).toBe(true);
  });

  it.each([["ejemplo.com"], ["sc-domain:"], ["https://sin-barra.com"]])(
    "rechaza propiedades mal formadas (%s)",
    (sitio) => {
      expect(GscSnapshot.safeParse({ ...gsc, sitio }).success).toBe(false);
    },
  );

  it("rechaza más clics que impresiones, posición < 1 y país mal formado", () => {
    const fila = gsc.filas[0]!;
    for (const cambio of [{ clics: 61 }, { posicion: 0.5 }, { pais: "PT" }]) {
      expect(GscSnapshot.safeParse({ ...gsc, filas: [{ ...fila, ...cambio }] }).success).toBe(
        false,
      );
    }
  });
});

describe("contrato Trends", () => {
  const trends = {
    terminos: ["café", "té"],
    geo: "PT",
    desde: "2026-01-01",
    hasta: "2026-11-01",
    interes: [{ fecha: "2026-01-04", valores: { café: 80, té: 35 } }],
    relacionadas: [{ termino: "café", consulta: "café cerca", tipo: "en-alza", valor: 250 }],
    regiones: [{ termino: "café", region: "Lisboa", codigo: "PT-11", interes: 100 }],
    obtenidoEn: "2026-11-02T10:00:00Z",
  };

  it("acepta un snapshot válido", () => {
    expect(TrendsSnapshot.safeParse(trends).success).toBe(true);
  });

  it("rechaza más de 5 términos, interés fuera de 0-100 y términos no declarados", () => {
    expect(
      TrendsSnapshot.safeParse({ ...trends, terminos: ["a", "b", "c", "d", "e", "f"] }).success,
    ).toBe(false);
    expect(
      TrendsSnapshot.safeParse({
        ...trends,
        interes: [{ fecha: "2026-01-04", valores: { café: 101 } }],
      }).success,
    ).toBe(false);
    expect(
      TrendsSnapshot.safeParse({
        ...trends,
        interes: [{ fecha: "2026-01-04", valores: { mate: 10 } }],
      }).success,
    ).toBe(false);
  });
});

describe("contrato GEO", () => {
  const obs = {
    fecha: "2026-11-01",
    motor: "chatgpt" as const,
    consulta: "mejor café en Lisboa",
    marca: "BECO",
    mencionada: true,
    citadaComoFuente: true,
    posicion: 2,
    urlsCitadas: ["https://beco.example/"],
  };
  const geo = {
    marcaCliente: "BECO",
    competidores: ["Rival"],
    desde: "2026-11-01",
    hasta: "2026-11-30",
    observaciones: [obs],
    obtenidoEn: "2026-11-30T10:00:00Z",
  };

  it("acepta un snapshot válido", () => {
    expect(GeoSnapshot.safeParse(geo).success).toBe(true);
  });

  it("rechaza marcas no declaradas y observaciones incoherentes", () => {
    for (const cambio of [
      { marca: "Desconocida" },
      { mencionada: false }, // citada como fuente sin mención
      { citadaComoFuente: false }, // URLs citadas sin ser fuente
      { motor: "claude" },
    ]) {
      expect(
        GeoSnapshot.safeParse({ ...geo, observaciones: [{ ...obs, ...cambio }] }).success,
      ).toBe(false);
    }
  });
});
