import { describe, expect, it } from "vitest";
import type { Ga4Snapshot, GeoSnapshot, GscSnapshot, MetaAdsSnapshot } from "@/lib/contracts";
import { evaluate } from "./evaluate";
import { calcularMetricas } from "./metrics";
import { construirTablero } from "./tablero";

// ahora = 2026-05-15 con 7 días: actual 05-08..05-14 (SIN datos), anterior 05-01..05-07 (con datos).
const AHORA = new Date("2026-05-15T12:00:00Z");
const OBTENIDO = "2026-05-15T11:00:00.000Z";
const ACT = { gsc: OBTENIDO, ga4: OBTENIDO, trends: null, geo: OBTENIDO, metaAds: OBTENIDO };

const gsc: GscSnapshot = {
  sitio: "sc-domain:ejemplo.com",
  desde: "2026-04-01",
  hasta: "2026-05-14",
  totalesDiarios: [{ fecha: "2026-05-03", clics: 500, impresiones: 20000, posicion: 6 }],
  filas: [],
  obtenidoEn: OBTENIDO,
};

const ga4: Ga4Snapshot = {
  propiedadId: "properties/1",
  moneda: "EUR",
  zonaHoraria: "Europe/Madrid",
  desde: "2026-04-01",
  hasta: "2026-05-14",
  filas: [
    {
      fecha: "2026-05-03",
      canal: "Organic Search",
      campana: "(organic)",
      sesiones: 1000,
      usuariosActivos: 800,
      usuariosNuevos: 400,
      sesionesConInteraccion: 600,
      eventosClave: 50,
      transacciones: 0,
      vistasProducto: 0,
      agregadosCarrito: 0,
      agregadosFavoritos: 0,
      iniciosCheckout: 0,
      ingresos: 0,
      tiempoInteraccionSeg: 1000,
    },
  ],
  paginas: [],
  usuariosActivosTotales: 800,
  obtenidoEn: OBTENIDO,
} as Ga4Snapshot;

const geo: GeoSnapshot = {
  marcaCliente: "BECO",
  competidores: ["Rival"],
  desde: "2026-04-01",
  hasta: "2026-05-14",
  observaciones: [
    {
      fecha: "2026-05-03",
      motor: "chatgpt",
      consulta: "mejor cafe",
      marca: "BECO",
      mencionada: true,
      citadaComoFuente: false,
      urlsCitadas: [],
    },
  ],
  obtenidoEn: OBTENIDO,
};

const metaAds: MetaAdsSnapshot = {
  cuentaId: "act_123",
  moneda: "EUR",
  zonaHoraria: "Europe/Madrid",
  desde: "2026-04-01",
  hasta: "2026-05-14",
  filas: [
    {
      fecha: "2026-05-03",
      campanaId: "1",
      campana: "C",
      objetivo: "OUTCOME_SALES",
      gasto: 500,
      impresiones: 50000,
      alcance: 20000,
      clicsEnlace: 800,
      compras: 20,
      valorCompras: 2000,
      leads: 0,
      clics: 900,
      visitasPaginaDestino: 0,
      visitasPerfilInstagram: 0,
      resultados: 0,
      tipoResultado: "",
    },
  ],
  alcancePorRango: [],
  campanas: [],
  alcancePorCampana: [],
  anunciosPorRango: [],
  anuncios: [],
  anunciosDiario: [],
  coberturaAnunciosDiario: null,
  obtenidoEn: OBTENIDO,
};

function resultados() {
  const tablero = construirTablero({
    cliente: { nombre: "C", slug: "c" },
    ahora: AHORA,
    snapshots: { gsc, ga4, geo, metaAds },
    actualizacion: ACT,
    esDemo: false,
    preset: "7d",
  });
  return { tablero, metrics: calcularMetricas(tablero, { geo }) };
}

describe("periodo actual sin datos y anterior con datos (sync retrasada)", () => {
  it("los KPI llevan sinDato en el tablero (no un 0 que parezca caída del 100 %)", () => {
    const { tablero } = resultados();
    expect(tablero.seo!.kpis.clics).toMatchObject({ sinDato: true, variacion: null });
    expect(tablero.trafico!.kpis.sesiones).toMatchObject({ sinDato: true, variacion: null });
    expect(tablero.geo!.kpis.cuotaDeVoz.sinDato).toBe(true);
    expect(tablero.anuncios!.kpis.gasto?.sinDato).toBe(true);
    for (const g of tablero.resumen!.grupos) {
      expect(g.conectado).toBe(true);
      for (const k of g.kpis) expect(k).toMatchObject({ sinDato: true, variacion: null });
    }
  });

  it("las métricas quedan en null y las reglas en sin-datos", () => {
    const { metrics } = resultados();
    expect(metrics.metricas["gsc.clics"]).toMatchObject({ valor: null, variacion: null });
    expect(metrics.metricas["ga4.sesiones"]).toMatchObject({ valor: null, variacion: null });
    const rs = evaluate(metrics);
    for (const id of [
      "gsc.caida-clics",
      "gsc.caida-ctr",
      "ga4.caida-sesiones",
      "ga4.caida-organico",
      "ga4.caida-tasa-conversion",
      "geo.caida-visibilidad",
      "metaAds.roas-bajo",
      "metaAds.gasto-sin-compras",
      "metaAds.sube-coste-compra",
      "metaAds.frecuencia-alta",
    ]) {
      expect(rs.find((r) => r.ruleId === id)!.estado, id).toBe("sin-datos");
    }
    expect(rs.some((r) => r.estado === "disparada")).toBe(false);
  });
});
