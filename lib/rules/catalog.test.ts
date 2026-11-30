import { describe, expect, it } from "vitest";
import { RuleId, type EstadoRegla, type MetricaId, type Severidad } from "@/lib/contracts";
import {
  CATALOGO,
  buscarRegla,
  resolverUmbrales,
  umbralesPorDefecto,
  validarUmbrales,
} from "./catalog";
import { crearMetricas, type ParMetrica } from "./__fixtures__/metricas";

type Pares = Partial<Record<MetricaId, ParMetrica>>;
interface Caso {
  nombre: string;
  pares: Pares;
  estado: EstadoRegla;
  severidad?: Severidad;
}

function evaluar(ruleId: string, pares: Pares, umbrales: Record<string, number> = {}) {
  const regla = buscarRegla(ruleId)!;
  const m = crearMetricas(pares);
  return regla.evaluar(m, { ...umbralesPorDefecto(regla), ...umbrales });
}

const roas = (r: number, valorCompras: number, gasto = 200, compras = 3): Pares => ({
  "metaAds.roas": [r, 2],
  "metaAds.gasto": [gasto, 200],
  "metaAds.compras": [compras, 5],
  "metaAds.valorCompras": [valorCompras, 400],
});

const CASOS: Record<string, Caso[]> = {
  "gsc.caida-clics": [
    { nombre: "aviso", pares: { "gsc.clics": [75, 100] }, estado: "disparada", severidad: "aviso" },
    {
      nombre: "crítico",
      pares: { "gsc.clics": [50, 100] },
      estado: "disparada",
      severidad: "critico",
    },
    {
      nombre: "umbral exacto aviso (-20 %)",
      pares: { "gsc.clics": [80, 100] },
      estado: "disparada",
      severidad: "aviso",
    },
    {
      nombre: "umbral exacto crítico (-40 %)",
      pares: { "gsc.clics": [60, 100] },
      estado: "disparada",
      severidad: "critico",
    },
    { nombre: "no dispara", pares: { "gsc.clics": [90, 100] }, estado: "ok" },
    {
      nombre: "mínimo exacto de volumen (100)",
      pares: { "gsc.clics": [70, 100] },
      estado: "disparada",
      severidad: "aviso",
    },
    { nombre: "volumen bajo", pares: { "gsc.clics": [10, 99] }, estado: "sin-datos" },
    { nombre: "métrica ausente", pares: {}, estado: "sin-datos" },
    { nombre: "valor null", pares: { "gsc.clics": [null, 100] }, estado: "sin-datos" },
    { nombre: "anterior null", pares: { "gsc.clics": [50, null] }, estado: "sin-datos" },
    { nombre: "anterior 0", pares: { "gsc.clics": [50, 0] }, estado: "sin-datos" },
  ],
  "gsc.empeora-posicion": [
    {
      nombre: "dispara",
      pares: { "gsc.posicion": [9, 6], "gsc.impresiones": [5000, 5000] },
      estado: "disparada",
      severidad: "aviso",
    },
    {
      nombre: "umbral exacto (2 puestos)",
      pares: { "gsc.posicion": [8, 6], "gsc.impresiones": [1000, 900] },
      estado: "disparada",
      severidad: "aviso",
    },
    {
      nombre: "justo debajo",
      pares: { "gsc.posicion": [7.9, 6], "gsc.impresiones": [5000, 5000] },
      estado: "ok",
    },
    {
      nombre: "mejora",
      pares: { "gsc.posicion": [5, 8], "gsc.impresiones": [5000, 5000] },
      estado: "ok",
    },
    {
      nombre: "pocas impresiones",
      pares: { "gsc.posicion": [9, 6], "gsc.impresiones": [999, 900] },
      estado: "sin-datos",
    },
    {
      nombre: "posición null",
      pares: { "gsc.posicion": [null, 6], "gsc.impresiones": [5000, 5000] },
      estado: "sin-datos",
    },
    {
      nombre: "sin anterior",
      pares: { "gsc.posicion": [9, null], "gsc.impresiones": [5000, 5000] },
      estado: "sin-datos",
    },
    { nombre: "sin impresiones", pares: { "gsc.posicion": [9, 6] }, estado: "sin-datos" },
  ],
  "gsc.caida-ctr": [
    {
      nombre: "dispara",
      pares: { "gsc.ctr": [0.02, 0.03], "gsc.impresiones": [5000, 5000] },
      estado: "disparada",
      severidad: "aviso",
    },
    {
      nombre: "umbral exacto (-20 %)",
      pares: { "gsc.ctr": [0.04, 0.05], "gsc.impresiones": [1000, 1000] },
      estado: "disparada",
      severidad: "aviso",
    },
    {
      nombre: "no dispara",
      pares: { "gsc.ctr": [0.045, 0.05], "gsc.impresiones": [5000, 5000] },
      estado: "ok",
    },
    {
      nombre: "pocas impresiones",
      pares: { "gsc.ctr": [0.02, 0.03], "gsc.impresiones": [999, 999] },
      estado: "sin-datos",
    },
    {
      nombre: "ctr null",
      pares: { "gsc.ctr": [null, 0.03], "gsc.impresiones": [5000, 5000] },
      estado: "sin-datos",
    },
    {
      nombre: "ctr anterior 0",
      pares: { "gsc.ctr": [0.02, 0], "gsc.impresiones": [5000, 5000] },
      estado: "sin-datos",
    },
  ],
  "ga4.caida-sesiones": [
    {
      nombre: "aviso",
      pares: { "ga4.sesiones": [2863, 4210] },
      estado: "disparada",
      severidad: "aviso",
    },
    {
      nombre: "crítico",
      pares: { "ga4.sesiones": [2000, 4210] },
      estado: "disparada",
      severidad: "critico",
    },
    { nombre: "no dispara", pares: { "ga4.sesiones": [4000, 4210] }, estado: "ok" },
    {
      nombre: "mínimo exacto (200)",
      pares: { "ga4.sesiones": [100, 200] },
      estado: "disparada",
      severidad: "critico",
    },
    { nombre: "volumen bajo", pares: { "ga4.sesiones": [10, 199] }, estado: "sin-datos" },
    { nombre: "valor null", pares: { "ga4.sesiones": [null, 1000] }, estado: "sin-datos" },
    { nombre: "sin métrica", pares: {}, estado: "sin-datos" },
  ],
  "ga4.caida-organico": [
    {
      nombre: "aviso",
      pares: { "ga4.sesionesOrganicas": [700, 1000] },
      estado: "disparada",
      severidad: "aviso",
    },
    {
      nombre: "crítico exacto (-40 %)",
      pares: { "ga4.sesionesOrganicas": [600, 1000] },
      estado: "disparada",
      severidad: "critico",
    },
    { nombre: "no dispara", pares: { "ga4.sesionesOrganicas": [900, 1000] }, estado: "ok" },
    {
      nombre: "mínimo exacto (100)",
      pares: { "ga4.sesionesOrganicas": [80, 100] },
      estado: "disparada",
      severidad: "aviso",
    },
    { nombre: "volumen bajo", pares: { "ga4.sesionesOrganicas": [1, 99] }, estado: "sin-datos" },
    {
      nombre: "anterior null",
      pares: { "ga4.sesionesOrganicas": [100, null] },
      estado: "sin-datos",
    },
  ],
  "ga4.caida-tasa-conversion": [
    {
      nombre: "dispara",
      pares: {
        "ga4.tasaConversion": [0.02, 0.03],
        "ga4.sesiones": [1000, 1000],
        "ga4.conversiones": [20, 30],
      },
      estado: "disparada",
      severidad: "aviso",
    },
    {
      nombre: "umbral exacto (-25 %) y mínimos exactos",
      pares: {
        "ga4.tasaConversion": [0.0375, 0.05],
        "ga4.sesiones": [1000, 200],
        "ga4.conversiones": [10, 10],
      },
      estado: "disparada",
      severidad: "aviso",
    },
    {
      nombre: "no dispara",
      pares: {
        "ga4.tasaConversion": [0.029, 0.03],
        "ga4.sesiones": [1000, 1000],
        "ga4.conversiones": [29, 30],
      },
      estado: "ok",
    },
    {
      nombre: "pocas sesiones",
      pares: {
        "ga4.tasaConversion": [0.02, 0.03],
        "ga4.sesiones": [1000, 199],
        "ga4.conversiones": [20, 30],
      },
      estado: "sin-datos",
    },
    {
      nombre: "pocas conversiones",
      pares: {
        "ga4.tasaConversion": [0.02, 0.03],
        "ga4.sesiones": [1000, 1000],
        "ga4.conversiones": [20, 9],
      },
      estado: "sin-datos",
    },
    {
      nombre: "tasa null (sesiones 0)",
      pares: {
        "ga4.tasaConversion": [null, 0.03],
        "ga4.sesiones": [0, 1000],
        "ga4.conversiones": [0, 30],
      },
      estado: "sin-datos",
    },
    { nombre: "sin métricas", pares: {}, estado: "sin-datos" },
  ],
  "ga4.crece-trafico": [
    {
      nombre: "dispara (info)",
      pares: { "ga4.sesiones": [1500, 1000] },
      estado: "disparada",
      severidad: "info",
    },
    {
      nombre: "umbral exacto (+25 %)",
      pares: { "ga4.sesiones": [1250, 1000] },
      estado: "disparada",
      severidad: "info",
    },
    { nombre: "justo debajo", pares: { "ga4.sesiones": [1249, 1000] }, estado: "ok" },
    { nombre: "cae", pares: { "ga4.sesiones": [500, 1000] }, estado: "ok" },
    { nombre: "volumen bajo", pares: { "ga4.sesiones": [400, 199] }, estado: "sin-datos" },
    { nombre: "anterior null", pares: { "ga4.sesiones": [400, null] }, estado: "sin-datos" },
  ],
  "metaAds.roas-bajo": [
    { nombre: "crítico", pares: roas(0.8, 160), estado: "disparada", severidad: "critico" },
    { nombre: "aviso", pares: roas(1.2, 240), estado: "disparada", severidad: "aviso" },
    {
      nombre: "ROAS = 1 es aviso (el crítico es estricto)",
      pares: roas(1, 200),
      estado: "disparada",
      severidad: "aviso",
    },
    { nombre: "ROAS = 1,5 no dispara (estricto)", pares: roas(1.5, 300), estado: "ok" },
    {
      nombre: "gasto mínimo exacto (100)",
      pares: roas(0.5, 50, 100, 1),
      estado: "disparada",
      severidad: "critico",
    },
    { nombre: "gasto bajo", pares: roas(0.5, 50, 99, 1), estado: "sin-datos" },
    { nombre: "sin compras ni valor", pares: roas(0, 0, 200, 0), estado: "sin-datos" },
    {
      nombre: "roas null",
      pares: { ...roas(0, 0), "metaAds.roas": [null, 2] },
      estado: "sin-datos",
    },
    { nombre: "sin métricas", pares: {}, estado: "sin-datos" },
  ],
  "metaAds.gasto-sin-compras": [
    {
      nombre: "dispara",
      pares: { "metaAds.gasto": [200, 200], "metaAds.compras": [0, 4] },
      estado: "disparada",
      severidad: "critico",
    },
    {
      nombre: "gasto mínimo exacto (100)",
      pares: { "metaAds.gasto": [100, 100], "metaAds.compras": [0, 4] },
      estado: "disparada",
      severidad: "critico",
    },
    {
      nombre: "con compras",
      pares: { "metaAds.gasto": [200, 200], "metaAds.compras": [2, 4] },
      estado: "ok",
    },
    {
      nombre: "gasto bajo",
      pares: { "metaAds.gasto": [99, 100], "metaAds.compras": [0, 4] },
      estado: "sin-datos",
    },
    {
      nombre: "nunca hubo compras (cuenta sin objetivo de venta)",
      pares: { "metaAds.gasto": [200, 200], "metaAds.compras": [0, 0] },
      estado: "sin-datos",
    },
    {
      nombre: "sin periodo anterior",
      pares: { "metaAds.gasto": [200, null], "metaAds.compras": [0, null] },
      estado: "sin-datos",
    },
    {
      nombre: "compras null",
      pares: { "metaAds.gasto": [200, 200], "metaAds.compras": [null, 4] },
      estado: "sin-datos",
    },
  ],
  "metaAds.sube-coste-compra": [
    {
      nombre: "aviso",
      pares: { "metaAds.costePorCompra": [28, 20], "metaAds.compras": [10, 10] },
      estado: "disparada",
      severidad: "aviso",
    },
    {
      nombre: "crítico",
      pares: { "metaAds.costePorCompra": [40, 20], "metaAds.compras": [10, 10] },
      estado: "disparada",
      severidad: "critico",
    },
    {
      nombre: "umbral exacto aviso (+30 %)",
      pares: { "metaAds.costePorCompra": [26, 20], "metaAds.compras": [10, 10] },
      estado: "disparada",
      severidad: "aviso",
    },
    {
      nombre: "umbral exacto crítico (+60 %)",
      pares: { "metaAds.costePorCompra": [32, 20], "metaAds.compras": [10, 10] },
      estado: "disparada",
      severidad: "critico",
    },
    {
      nombre: "no dispara",
      pares: { "metaAds.costePorCompra": [22, 20], "metaAds.compras": [10, 10] },
      estado: "ok",
    },
    {
      nombre: "mínimo exacto de compras (5)",
      pares: { "metaAds.costePorCompra": [40, 20], "metaAds.compras": [5, 5] },
      estado: "disparada",
      severidad: "critico",
    },
    {
      nombre: "pocas compras ahora",
      pares: { "metaAds.costePorCompra": [40, 20], "metaAds.compras": [4, 10] },
      estado: "sin-datos",
    },
    {
      nombre: "pocas compras antes",
      pares: { "metaAds.costePorCompra": [40, 20], "metaAds.compras": [10, 4] },
      estado: "sin-datos",
    },
    {
      nombre: "coste null",
      pares: { "metaAds.costePorCompra": [null, 20], "metaAds.compras": [0, 10] },
      estado: "sin-datos",
    },
  ],
  "metaAds.frecuencia-alta": [
    {
      nombre: "aviso",
      pares: { "metaAds.frecuencia": [3.5, 2], "metaAds.impresiones": [10000, 9000] },
      estado: "disparada",
      severidad: "aviso",
    },
    {
      nombre: "umbral exacto aviso (3)",
      pares: { "metaAds.frecuencia": [3, 2], "metaAds.impresiones": [10000, 9000] },
      estado: "disparada",
      severidad: "aviso",
    },
    {
      nombre: "umbral exacto crítico (5)",
      pares: { "metaAds.frecuencia": [5, 2], "metaAds.impresiones": [10000, 9000] },
      estado: "disparada",
      severidad: "critico",
    },
    {
      nombre: "no dispara",
      pares: { "metaAds.frecuencia": [2.9, 2], "metaAds.impresiones": [10000, 9000] },
      estado: "ok",
    },
    {
      nombre: "mínimo exacto de impresiones (5.000)",
      pares: { "metaAds.frecuencia": [4, 2], "metaAds.impresiones": [5000, 5000] },
      estado: "disparada",
      severidad: "aviso",
    },
    {
      nombre: "pocas impresiones",
      pares: { "metaAds.frecuencia": [4, 2], "metaAds.impresiones": [4999, 5000] },
      estado: "sin-datos",
    },
    {
      nombre: "frecuencia null (alcance 0)",
      pares: { "metaAds.frecuencia": [null, 2], "metaAds.impresiones": [10000, 9000] },
      estado: "sin-datos",
    },
  ],
  "geo.caida-visibilidad": [
    {
      nombre: "dispara",
      pares: { "geo.visibilidad": [0.2, 0.3] },
      estado: "disparada",
      severidad: "aviso",
    },
    {
      nombre: "umbral exacto (5 pp)",
      pares: { "geo.visibilidad": [0.25, 0.3] },
      estado: "disparada",
      severidad: "aviso",
    },
    { nombre: "justo debajo", pares: { "geo.visibilidad": [0.26, 0.3] }, estado: "ok" },
    { nombre: "sube", pares: { "geo.visibilidad": [0.4, 0.3] }, estado: "ok" },
    { nombre: "valor null", pares: { "geo.visibilidad": [null, 0.3] }, estado: "sin-datos" },
    { nombre: "anterior null", pares: { "geo.visibilidad": [0.2, null] }, estado: "sin-datos" },
    { nombre: "sin métrica", pares: {}, estado: "sin-datos" },
  ],
};

describe("catálogo", () => {
  it("ids únicos, válidos y con defaults completos", () => {
    const ids = CATALOGO.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const r of CATALOGO) {
      expect(RuleId.safeParse(r.id).success).toBe(true);
      expect(r.id.startsWith(`${r.fuente}.`)).toBe(true);
      expect(r.pregunta.length).toBeGreaterThan(10);
      expect(Object.keys(umbralesPorDefecto(r)).length).toBeGreaterThan(0);
    }
  });

  it("todas las reglas tienen casos de prueba", () => {
    expect(Object.keys(CASOS).sort()).toEqual(CATALOGO.map((r) => r.id).sort());
  });

  it("la única oportunidad es crece-trafico", () => {
    expect(CATALOGO.filter((r) => r.categoria === "oportunidad").map((r) => r.id)).toEqual([
      "ga4.crece-trafico",
    ]);
  });
});

for (const [ruleId, casos] of Object.entries(CASOS)) {
  describe(ruleId, () => {
    it("tiene un caso que dispara, uno que no y uno sin-datos", () => {
      const estados = new Set(casos.map((c) => c.estado));
      expect(estados).toEqual(new Set(["disparada", "ok", "sin-datos"]));
    });
    for (const c of casos) {
      it(c.nombre, () => {
        const r = evaluar(ruleId, c.pares);
        expect(r.estado).toBe(c.estado);
        expect(r.severidad).toBe(c.estado === "disparada" ? c.severidad : null);
        if (c.estado === "disparada") expect(r.mensaje.length).toBeGreaterThan(0);
        else expect(r.mensaje).toBe("");
        // La evidencia es exactamente la cifra de Metrics, sin redondear.
        const m = crearMetricas(c.pares);
        for (const e of r.evidencia) {
          const v = m.metricas[e.metrica]!;
          expect(e).toEqual({
            metrica: e.metrica,
            valor: v.valor,
            anterior: v.anterior,
            variacion: v.variacion,
            diferencia: v.diferencia,
          });
        }
      });
    }
  });
}

describe("mensajes", () => {
  it("sesiones: cifras en es-ES con agrupación de miles", () => {
    expect(evaluar("ga4.caida-sesiones", { "ga4.sesiones": [2863, 4210] }).mensaje).toBe(
      "Las sesiones bajaron un 32 % (de 4.210 a 2.863)",
    );
  });
  it("posición: puestos con coma decimal", () => {
    expect(
      evaluar("gsc.empeora-posicion", {
        "gsc.posicion": [9.5, 6.2],
        "gsc.impresiones": [5000, 5000],
      }).mensaje,
    ).toBe("La posición media empeoró 3,3 puestos (de 6,2 a 9,5)");
  });
  it("importes con la moneda de la cuenta", () => {
    const r = buscarRegla("metaAds.gasto-sin-compras")!;
    const m = crearMetricas(
      { "metaAds.gasto": [350, 200], "metaAds.compras": [0, 4] },
      { ga4: null, metaAds: "USD" },
    );
    const res = r.evaluar(m, umbralesPorDefecto(r));
    expect(res.mensaje).toContain("350");
    expect(res.mensaje).toMatch(/\$/);
  });
  it("visibilidad: puntos porcentuales", () => {
    expect(evaluar("geo.caida-visibilidad", { "geo.visibilidad": [0.245, 0.32] }).mensaje).toBe(
      "La visibilidad en IA bajó 7,5 puntos porcentuales (de 32,0 % a 24,5 %)",
    );
  });
  it("es determinístico", () => {
    const a = evaluar("ga4.caida-sesiones", { "ga4.sesiones": [2863, 4210] });
    const b = evaluar("ga4.caida-sesiones", { "ga4.sesiones": [2863, 4210] });
    expect(a).toEqual(b);
  });
});

describe("umbrales: casos de la revisión", () => {
  it("resolverUmbrales conserva pares que solo son válidos juntos", () => {
    const sesiones = buscarRegla("ga4.caida-sesiones")!;
    expect(resolverUmbrales(sesiones, { caidaAviso: 0.5, caidaCritico: 0.6 })).toEqual({
      caidaAviso: 0.5,
      caidaCritico: 0.6,
      minAnterior: 200,
    });
    const roas = buscarRegla("metaAds.roas-bajo")!;
    expect(resolverUmbrales(roas, { roasCritico: 0.5, roasAviso: 0.8 })).toEqual({
      roasCritico: 0.5,
      roasAviso: 0.8,
      gastoMinimo: 100,
    });
  });

  it("si el conjunto completo no es válido, descarta solo lo inválido", () => {
    const sesiones = buscarRegla("ga4.caida-sesiones")!;
    expect(
      resolverUmbrales(sesiones, { caidaAviso: 0.3, caidaCritico: 9, minAnterior: 10 }),
    ).toEqual({
      caidaAviso: 0.3,
      caidaCritico: 0.4,
      minAnterior: 10,
    });
  });

  it("rechaza umbrales absurdos", () => {
    const malos: [string, Record<string, number>][] = [
      ["ga4.caida-sesiones", { caidaAviso: 0 }],
      ["ga4.caida-sesiones", { caidaAviso: 0.001 }],
      ["ga4.caida-sesiones", { caidaCritico: 1.5 }],
      ["ga4.caida-sesiones", { minAnterior: 2e9 }],
      ["gsc.empeora-posicion", { subidaPuestos: 0 }],
      ["gsc.empeora-posicion", { subidaPuestos: 101 }],
      ["gsc.caida-ctr", { minImpresiones: 2e9 }],
      ["ga4.crece-trafico", { subidaMinima: 0 }],
      ["metaAds.roas-bajo", { roasAviso: 101 }],
      ["metaAds.roas-bajo", { gastoMinimo: 2e9 }],
      ["metaAds.gasto-sin-compras", { gastoMinimo: -1 }],
      ["metaAds.sube-coste-compra", { subidaAviso: 0 }],
      ["metaAds.frecuencia-alta", { frecuenciaAviso: 51 }],
      ["metaAds.frecuencia-alta", { frecuenciaCritico: 0 }],
      ["geo.caida-visibilidad", { caidaPuntos: 0 }],
      ["geo.caida-visibilidad", { caidaPuntos: 1.1 }],
    ];
    for (const [id, u] of malos)
      expect(validarUmbrales(id, u).ok, id + JSON.stringify(u)).toBe(false);
    expect(validarUmbrales("metaAds.roas-bajo", { roasAviso: 100, gastoMinimo: 1e9 }).ok).toBe(
      true,
    );
  });
});

describe("gsc.caida-ctr: volumen también en el periodo anterior", () => {
  it("pocas impresiones en el anterior → sin-datos", () => {
    const r = evaluar("gsc.caida-ctr", {
      "gsc.ctr": [0.02, 0.03],
      "gsc.impresiones": [5000, 999],
    });
    expect(r.estado).toBe("sin-datos");
  });
  it("impresiones anterior null → sin-datos", () => {
    const r = evaluar("gsc.caida-ctr", {
      "gsc.ctr": [0.02, 0.03],
      "gsc.impresiones": [5000, null],
    });
    expect(r.estado).toBe("sin-datos");
  });
});

describe("mensajes: la cifra mostrada no contradice el nivel", () => {
  it("frecuencia 4,996 (aviso) no se muestra como 5,00", () => {
    const r = evaluar("metaAds.frecuencia-alta", {
      "metaAds.frecuencia": [4.996, 2],
      "metaAds.impresiones": [10000, 9000],
    });
    expect(r.severidad).toBe("aviso");
    expect(r.mensaje).toContain("4,99 veces");
  });
  it("ROAS 0,9996 (crítico) no se muestra como 1,00", () => {
    const r = evaluar("metaAds.roas-bajo", roasMsg());
    expect(r.severidad).toBe("critico");
    expect(r.mensaje).toContain("ROAS es 0,99 ");
  });
  it("sin moneda conocida el importe va sin símbolo ni EUR asumido", () => {
    const regla = buscarRegla("metaAds.gasto-sin-compras")!;
    const m = crearMetricas(
      { "metaAds.gasto": [350, 200], "metaAds.compras": [0, 4] },
      { ga4: null, metaAds: null },
    );
    const msg = regla.evaluar(m, umbralesPorDefecto(regla)).mensaje;
    expect(msg).toContain("350 sin ninguna compra");
    for (const simbolo of ["€", "$", "EUR"]) expect(msg).not.toContain(simbolo);
  });
});

function roasMsg(): Pares {
  return {
    "metaAds.roas": [0.9996, 2],
    "metaAds.gasto": [200, 200],
    "metaAds.compras": [3, 5],
    "metaAds.valorCompras": [199.92, 400],
  };
}

describe("umbrales", () => {
  it("una sobrescritura cambia el resultado", () => {
    expect(evaluar("ga4.caida-sesiones", { "ga4.sesiones": [3800, 4210] }).estado).toBe("ok");
    expect(
      evaluar("ga4.caida-sesiones", { "ga4.sesiones": [3800, 4210] }, { caidaAviso: 0.05 }).estado,
    ).toBe("disparada");
  });

  it("validarUmbrales acepta parciales y devuelve el conjunto completo", () => {
    expect(validarUmbrales("ga4.caida-sesiones", { caidaAviso: 0.1 })).toEqual({
      ok: true,
      umbrales: { caidaAviso: 0.1, caidaCritico: 0.4, minAnterior: 200 },
    });
  });

  it("validarUmbrales rechaza regla desconocida, claves extra, rangos e incoherencias", () => {
    expect(validarUmbrales("ga4.nope", {}).ok).toBe(false);
    expect(validarUmbrales("ga4.caida-sesiones", { rara: 1 }).ok).toBe(false);
    expect(validarUmbrales("ga4.caida-sesiones", { caidaAviso: -1 }).ok).toBe(false);
    expect(validarUmbrales("ga4.caida-sesiones", { caidaAviso: 2 }).ok).toBe(false);
    expect(validarUmbrales("ga4.caida-sesiones", { caidaAviso: Number.NaN }).ok).toBe(false);
    expect(validarUmbrales("ga4.caida-sesiones", { caidaAviso: 0.5, caidaCritico: 0.1 })).toEqual({
      ok: false,
      error: "caidaCritico debe ser ≥ caidaAviso",
    });
  });

  it("resolverUmbrales ignora claves desconocidas e inválidas y conserva las válidas", () => {
    const regla = buscarRegla("ga4.caida-sesiones")!;
    expect(
      resolverUmbrales(regla, { caidaAviso: 0.1, caidaCritico: -5, rara: 9, minAnterior: 50 }),
    ).toEqual({ caidaAviso: 0.1, caidaCritico: 0.4, minAnterior: 50 });
  });
});
