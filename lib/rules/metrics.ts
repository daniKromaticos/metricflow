import {
  Metrics,
  type FuenteMetrica,
  type GeoSnapshot,
  type Kpi,
  type MetricaId,
  type TableroCliente,
  type ValorMetrica,
} from "@/lib/contracts";
import { variacion } from "./kpi";
import { indicadoresGeo } from "./tablero-geo";

/**
 * Métricas derivadas del tablero (función pura, sin I/O).
 *
 * Parte del TableroCliente ya calculado por construirTablero (no de los snapshots), así las
 * cifras de las reglas son exactamente las que se ven en el tablero.
 *
 * - Una sección null no aporta claves y su fuente no figura en `fuentes`.
 * - KPI con `sinDato` → todo null (el 0 del KPI es un marcador, no una medición).
 * - Nunca NaN ni Infinity: divisor 0 o null → null.
 */

function numeroOnull(n: number | null): number | null {
  return n !== null && Number.isFinite(n) ? n : null;
}

function armar(
  fuente: FuenteMetrica,
  formato: ValorMetrica["formato"],
  mejorSiBaja: boolean,
  valor: number | null,
  anterior: number | null,
): ValorMetrica {
  const v = numeroOnull(valor);
  const a = numeroOnull(anterior);
  return {
    fuente,
    formato,
    mejorSiBaja,
    valor: v,
    anterior: a,
    variacion: v !== null ? variacion(v, a) : null,
    diferencia: v !== null && a !== null ? v - a : null,
  };
}

/** ValorMetrica de un KPI del tablero. */
function desdeKpi(fuente: FuenteMetrica, kpi: Kpi): ValorMetrica {
  if (kpi.sinDato) return armar(fuente, kpi.formato, kpi.mejorSiBaja, null, null);
  return armar(fuente, kpi.formato, kpi.mejorSiBaja, kpi.valor, kpi.anterior);
}

/** Como `desdeKpi`, pero un KPI ausente (p. ej. recortado para el rol cliente) es "sin dato". */
function desdeKpiOpcional(
  fuente: FuenteMetrica,
  formato: ValorMetrica["formato"],
  kpi: Kpi | undefined,
): ValorMetrica {
  return kpi ? desdeKpi(fuente, kpi) : armar(fuente, formato, false, null, null);
}

function cociente(a: number | null, b: number | null): number | null {
  if (a === null || b === null || b === 0) return null;
  return numeroOnull(a / b);
}

/** Derivada num / den, calculada por separado para el periodo actual y el anterior. */
function derivada(
  fuente: FuenteMetrica,
  formato: ValorMetrica["formato"],
  num: ValorMetrica,
  den: ValorMetrica,
): ValorMetrica {
  return armar(
    fuente,
    formato,
    false,
    cociente(num.valor, den.valor),
    cociente(num.anterior, den.anterior),
  );
}

/**
 * `opciones.geo` (opcional): snapshot GEO del que sale `geo.visibilidad` (menciones / observaciones
 * del cliente en el periodo del tablero). La visibilidad ya no viaja en el Resumen ni en SeccionGeo;
 * sin snapshot no se inventa la métrica.
 */
export function calcularMetricas(
  tablero: TableroCliente,
  opciones?: { geo?: GeoSnapshot | null },
): Metrics {
  const fuentes: FuenteMetrica[] = [];
  const metricas: Partial<Record<MetricaId, ValorMetrica>> = {};

  const { seo, trafico, geo, periodo } = tablero;
  const anuncios = tablero.anuncios ?? null;

  if (seo) {
    fuentes.push("gsc");
    metricas["gsc.clics"] = desdeKpi("gsc", seo.kpis.clics);
    metricas["gsc.impresiones"] = desdeKpi("gsc", seo.kpis.impresiones);
    metricas["gsc.ctr"] = desdeKpi("gsc", seo.kpis.ctr);
    metricas["gsc.posicion"] = desdeKpi("gsc", seo.kpis.posicionMedia);
  }

  if (trafico) {
    fuentes.push("ga4");
    const k = trafico.kpis;
    const sesiones = desdeKpi("ga4", k.sesiones);
    const organicas = desdeKpi("ga4", k.sesionesOrganicas);
    const conversiones = desdeKpi("ga4", k.conversiones);
    metricas["ga4.usuarios"] = desdeKpi("ga4", k.usuarios);
    metricas["ga4.sesiones"] = sesiones;
    metricas["ga4.sesionesOrganicas"] = organicas;
    metricas["ga4.conversiones"] = conversiones;
    metricas["ga4.ingresos"] = desdeKpiOpcional("ga4", "moneda", k.ingresos);
    metricas["ga4.tiempoInteraccionMedio"] = desdeKpiOpcional(
      "ga4",
      "duracion",
      k.tiempoInteraccionMedio,
    );
    metricas["ga4.tasaConversion"] = derivada("ga4", "porcentaje", conversiones, sesiones);
    metricas["ga4.proporcionOrganica"] = derivada("ga4", "porcentaje", organicas, sesiones);
  }

  if (geo) {
    fuentes.push("geo");
    const snapGeo = opciones?.geo;
    if (snapGeo) {
      const a = indicadoresGeo(snapGeo, periodo.desde, periodo.hasta);
      const p = indicadoresGeo(snapGeo, periodo.anteriorDesde, periodo.anteriorHasta);
      metricas["geo.visibilidad"] = a.hayDatos
        ? armar("geo", "porcentaje", false, a.visibilidad, p.hayDatos ? p.visibilidad : null)
        : armar("geo", "porcentaje", false, null, null);
    }
    metricas["geo.cuotaDeVoz"] = desdeKpi("geo", geo.kpis.cuotaDeVoz);
  }

  if (anuncios) {
    fuentes.push("metaAds");
    const k = anuncios.kpis;
    const impresiones = desdeKpi("metaAds", k.impresiones);
    const alcance = desdeKpi("metaAds", k.alcance);
    metricas["metaAds.gasto"] = desdeKpiOpcional("metaAds", "moneda", k.gasto);
    metricas["metaAds.impresiones"] = impresiones;
    metricas["metaAds.alcance"] = alcance;
    metricas["metaAds.clicsEnlace"] = desdeKpi("metaAds", k.clicsEnlace);
    metricas["metaAds.ctr"] = desdeKpiOpcional("metaAds", "porcentaje", k.ctr);
    metricas["metaAds.cpm"] = desdeKpiOpcional("metaAds", "moneda", k.cpm);
    metricas["metaAds.compras"] = desdeKpiOpcional("metaAds", "decimal", k.compras);
    metricas["metaAds.valorCompras"] = desdeKpiOpcional("metaAds", "moneda", k.valorCompras);
    metricas["metaAds.roas"] = desdeKpiOpcional("metaAds", "decimal", k.roas);
    metricas["metaAds.costePorCompra"] = desdeKpiOpcional("metaAds", "moneda", k.costePorCompra);
    metricas["metaAds.frecuencia"] = derivada("metaAds", "decimal", impresiones, alcance);
  }

  return Metrics.parse({
    cliente: { slug: tablero.cliente.slug },
    periodo: tablero.periodo,
    fuentes,
    metricas,
    monedas: { ga4: trafico?.moneda ?? null, metaAds: anuncios?.moneda ?? null },
  });
}
