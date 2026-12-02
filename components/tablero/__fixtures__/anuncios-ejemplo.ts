import type {
  CampanaAnuncios,
  Kpi,
  ResultadoCampana,
  SeccionAnunciosCompleta,
  SerieMensual,
  TableroCliente,
} from "@/lib/contracts";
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

const RES_COMPRAS: ResultadoCampana = {
  tipo: "actions:omni_purchase",
  etiqueta: "Compras",
  etiquetaCoste: "Por compra",
};
const RES_VISITAS: ResultadoCampana = {
  tipo: "actions:omni_landing_page_view",
  etiqueta: "Visitas a la página de destino",
  etiquetaCoste: "Por visita a la página de destino",
};

/** Campaña con todo en cero salvo lo indicado (una campaña sin actividad). */
function campana(
  parcial: Partial<CampanaAnuncios> & Pick<CampanaAnuncios, "campanaId" | "campana">,
): CampanaAnuncios {
  return {
    objetivo: "",
    estado: null,
    presupuesto: null,
    resultado: null,
    resultados: 0,
    costePorResultado: null,
    tasaResultados: null,
    gasto: 0,
    impresiones: 0,
    alcance: null,
    clics: 0,
    clicsEnlace: 0,
    ctrTodos: null,
    ctr: null,
    visitasPerfilInstagram: 0,
    visitasPaginaDestino: 0,
    compras: 0,
    valorCompras: 0,
    roas: null,
    costePorCompra: null,
    ...parcial,
  };
}

export const anunciosEjemplo: SeccionAnunciosCompleta = {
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
  presupuestoVisible: true,
  campanas: [
    campana({
      campanaId: "1201",
      campana: "Conversión · Cafés de especialidad",
      objetivo: "OUTCOME_SALES",
      estado: "activa",
      presupuesto: { tipo: "diario", importe: 25_000 },
      resultado: RES_COMPRAS,
      resultados: 214,
      costePorResultado: 3364,
      tasaResultados: 0.0006,
      gasto: 720_000,
      impresiones: 340_100,
      alcance: 98_400,
      clics: 8_120,
      clicsEnlace: 5_900,
      ctrTodos: 0.0239,
      ctr: 0.0173,
      visitasPerfilInstagram: 410,
      visitasPaginaDestino: 4_870,
      compras: 214,
      valorCompras: 3_900_000,
      roas: 5.42,
      costePorCompra: 3364,
    }),
    campana({
      campanaId: "1202",
      campana: "Remarketing · Carrito abandonado",
      objetivo: "OUTCOME_SALES",
      estado: "en_pausa",
      presupuesto: { tipo: "total", importe: 400_000 },
      resultado: RES_COMPRAS,
      resultados: 98,
      costePorResultado: 3163,
      tasaResultados: 0.00066,
      gasto: 310_000,
      impresiones: 148_000,
      alcance: null,
      clics: 3_700,
      clicsEnlace: 2_940,
      ctrTodos: 0.025,
      ctr: 0.0199,
      visitasPerfilInstagram: 120,
      visitasPaginaDestino: 2_410,
      compras: 98,
      valorCompras: 1_560_000,
      roas: 5.03,
      costePorCompra: 3163,
    }),
    campana({
      campanaId: "1203",
      campana: "Tráfico · Blog V60",
      objetivo: "OUTCOME_TRAFFIC",
      estado: "con_problemas",
      presupuesto: { tipo: "conjuntos" },
      resultado: RES_VISITAS,
      resultados: 870,
      costePorResultado: 253,
      tasaResultados: 0.007,
      gasto: 220_000,
      impresiones: 124_300,
      alcance: 61_000,
      clics: 1_900,
      clicsEnlace: 1_000,
      ctrTodos: 0.0153,
      ctr: 0.008,
      visitasPerfilInstagram: 35,
      visitasPaginaDestino: 870,
    }),
    campana({
      campanaId: "1204",
      campana: "Reconocimiento · Lanzamiento",
      estado: null,
      presupuesto: null,
      resultado: null,
    }),
    campana({
      campanaId: "1205",
      campana: "Campaña antigua · Navidad 2025",
      estado: "archivada",
      presupuesto: { tipo: "diario", importe: 8_000 },
      resultado: null,
      gasto: 15_000,
      impresiones: 9_000,
      alcance: 4_100,
      clics: 150,
      clicsEnlace: 90,
      ctrTodos: 0.0167,
      ctr: 0.01,
    }),
  ],
  totalesCampanas: {
    numeroCampanas: 5,
    mixto: true,
    resultado: null,
    resultados: null,
    costePorResultado: null,
    gasto: 1_265_000,
    impresiones: 621_400,
    alcance: 184_200,
    clics: 13_870,
    clicsEnlace: 9_930,
    ctrTodos: 0.0223,
    visitasPerfilInstagram: 565,
    visitasPaginaDestino: 8_150,
  },
};

/** Tablero de ejemplo con Meta Ads conectado. */
export const tableroConAnuncios: TableroCliente = {
  ...tableroEjemplo,
  actualizacion: { ...tableroEjemplo.actualizacion, metaAds: "2026-11-26T09:30:00.000Z" },
  anuncios: anunciosEjemplo,
};
