import type { Kpi, SerieMensual, TableroCliente } from "@/lib/contracts";
import { tableroEjemplo } from "./tablero-ejemplo";

/** Fixture de la sección Anuncios (Meta Ads). Cifras inventadas pero coherentes entre sí. */

function kpi(
  etiqueta: string,
  valor: number,
  anterior: number | null,
  formato: Kpi["formato"],
  mejorSiBaja = false,
): Kpi {
  const variacion = anterior ? (valor - anterior) / anterior : null;
  return { etiqueta, valor, anterior, variacion, formato, mejorSiBaja };
}

const MESES = (tableroEjemplo.resumen?.evolucion[0]?.puntos ?? []).map((p) => p.mes);

function serie(
  clave: string,
  etiqueta: string,
  formato: SerieMensual["formato"],
  inicio: number,
  fin: number,
): SerieMensual {
  return {
    clave,
    etiqueta,
    formato,
    puntos: MESES.map((mes, i) => ({
      mes,
      valor: Math.round((inicio + ((fin - inicio) * i) / (MESES.length - 1)) * 100) / 100,
    })),
  };
}

export const anunciosEjemplo: NonNullable<TableroCliente["anuncios"]> = {
  moneda: "ARS",
  kpis: {
    gasto: kpi("Gasto", 1_250_000, 1_080_000, "moneda", true),
    compras: kpi("Compras", 312, 268, "entero"),
    valorCompras: kpi("Valor de compras", 5_460_000, 4_320_000, "moneda"),
    roas: kpi("ROAS", 4.37, 4.0, "decimal"),
    costePorCompra: { ...kpi("Coste por compra", 0, null, "moneda", true), sinDato: true },
    alcance: kpi("Alcance", 184_200, 171_500, "entero"),
    impresiones: kpi("Impresiones", 612_400, 566_900, "entero"),
    clicsEnlace: kpi("Clics en enlaces", 9840, 8750, "entero"),
    ctr: kpi("CTR", 0.0161, 0.0154, "porcentaje"),
    cpc: kpi("CPC", 127, 123, "moneda", true),
    cpm: kpi("CPM", 2041, 1905, "moneda", true),
  },
  evolucion: [
    serie("gasto", "Gasto", "moneda", 700_000, 1_250_000),
    serie("compras", "Compras", "entero", 150, 312),
    serie("valorCompras", "Valor de compras", "moneda", 2_600_000, 5_460_000),
    serie("roas", "ROAS", "decimal", 3.2, 4.37),
  ],
  campanas: [
    {
      campanaId: "1201",
      campana: "Conversión · Cafés de especialidad",
      objetivo: "OUTCOME_SALES",
      gasto: 720_000,
      impresiones: 340_100,
      clicsEnlace: 5_900,
      ctr: 0.0173,
      compras: 214,
      valorCompras: 3_900_000,
      roas: 5.42,
      costePorCompra: 3364,
    },
    {
      campanaId: "1202",
      campana: "Remarketing · Carrito abandonado",
      objetivo: "OUTCOME_SALES",
      gasto: 310_000,
      impresiones: 148_000,
      clicsEnlace: 2_940,
      ctr: 0.0199,
      compras: 98,
      valorCompras: 1_560_000,
      roas: 5.03,
      costePorCompra: 3163,
    },
    {
      campanaId: "1203",
      campana: "Tráfico · Blog V60",
      objetivo: "OUTCOME_TRAFFIC",
      gasto: 220_000,
      impresiones: 124_300,
      clicsEnlace: 1_000,
      ctr: 0.008,
      compras: 0,
      valorCompras: 0,
      roas: 0,
      costePorCompra: null,
    },
    {
      campanaId: "1204",
      campana: "Reconocimiento · Lanzamiento",
      objetivo: "",
      gasto: 0,
      impresiones: 0,
      clicsEnlace: 0,
      ctr: null,
      compras: 0,
      valorCompras: 0,
      roas: null,
      costePorCompra: null,
    },
  ],
};

/** Tablero de ejemplo con Meta Ads conectado. */
export const tableroConAnuncios: TableroCliente = {
  ...tableroEjemplo,
  actualizacion: { ...tableroEjemplo.actualizacion, metaAds: "2026-11-26T09:30:00.000Z" },
  anuncios: anunciosEjemplo,
};
