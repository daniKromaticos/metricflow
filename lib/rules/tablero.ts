import {
  TableroCliente,
  type GeoSnapshot,
  type MetaAdsSnapshot,
  type Ga4Snapshot,
  type GscSnapshot,
  type TrendsSnapshot,
} from "@/lib/contracts";
import { crearKpi, kpiSiHayDatos, kpisSiHayDatos, kpiVacio } from "./kpi";
import { calcularPeriodo, ultimosMeses } from "./periodos";
import { construirAnuncios } from "./tablero-anuncios";
import { construirGeo, evolucionVisibilidad, indicadoresGeo } from "./tablero-geo";
import { construirSeo, evolucionGsc, totalesGsc } from "./tablero-seo";
import { construirTendencias } from "./tablero-tendencias";
import { construirTrafico, evolucionSesiones, totalesGa4 } from "./tablero-trafico";

export interface EntradaTablero {
  cliente: { nombre: string; slug: string };
  /** Reloj inyectado: la función es pura y no lee la hora del sistema. */
  ahora: Date;
  snapshots: {
    gsc?: GscSnapshot;
    ga4?: Ga4Snapshot;
    trends?: TrendsSnapshot;
    geo?: GeoSnapshot;
    metaAds?: MetaAdsSnapshot;
  };
  /** Última sincronización de cada fuente (ISO) o null. */
  actualizacion: TableroCliente["actualizacion"];
  esDemo: boolean;
  /** Duración del periodo en días; por defecto 28. */
  diasPeriodo?: number;
}

/**
 * Calcula el tablero de un cliente a partir de los snapshots (función pura, sin I/O).
 *
 * - Periodo: los `diasPeriodo` días completos que terminan AYER (zona de la agencia) y los mismos días justo
 *   antes. Series mensuales: últimos 12 meses con el mes en curso (parcial).
 * - Una fuente ausente deja su sección en null y sus KPI del resumen con valor 0 y anterior
 *   null (la UI lo marca "sin conectar" según `actualizacion`).
 * - Valida la salida contra el contrato antes de devolverla.
 */
export function construirTablero(entrada: EntradaTablero): TableroCliente {
  const { gsc, ga4, trends, geo, metaAds } = entrada.snapshots;
  const periodo = calcularPeriodo(entrada.ahora, entrada.diasPeriodo ?? 28);
  const meses = ultimosMeses(entrada.ahora, 12);

  const resumen = {
    kpis: {
      clicsOrganicos: kpiVacio("Clics orgánicos", "entero"),
      impresiones: kpiVacio("Impresiones", "entero"),
      posicionMedia: kpiVacio("Posición media", "posicion", true),
      ctr: kpiVacio("CTR", "porcentaje"),
      usuariosOrganicos: kpiVacio("Usuarios orgánicos", "entero"),
      sesionesOrganicas: kpiVacio("Sesiones orgánicas", "entero"),
      visibilidadIa: kpiVacio("Visibilidad en IA", "porcentaje"),
    },
    evolucion: [] as ReturnType<typeof evolucionGsc>,
  };

  if (gsc) {
    const a = totalesGsc(gsc, periodo.desde, periodo.hasta);
    const p = totalesGsc(gsc, periodo.anteriorDesde, periodo.anteriorHasta);
    const prev = (k: "clics" | "impresiones" | "ctr" | "posicion") => (p.hayDatos ? p[k] : null);
    // Sin datos en el periodo actual: sinDato, no un 0 que parezca una caída del 100 %.
    const kpis = kpisSiHayDatos(a.hayDatos, {
      clicsOrganicos: crearKpi("Clics orgánicos", a.clics, prev("clics"), "entero"),
      impresiones: crearKpi("Impresiones", a.impresiones, prev("impresiones"), "entero"),
      posicionMedia: crearKpi("Posición media", a.posicion, prev("posicion"), "posicion", true),
      ctr: crearKpi("CTR", a.ctr, prev("ctr"), "porcentaje"),
    });
    Object.assign(resumen.kpis, kpis);
    resumen.evolucion.push(...evolucionGsc(gsc, meses).filter((s) => s.clave !== "posicion"));
  }

  if (ga4) {
    const a = totalesGa4(ga4, periodo.desde, periodo.hasta);
    const p = totalesGa4(ga4, periodo.anteriorDesde, periodo.anteriorHasta);
    const hayPrev = p.hayDatos && p.cubierto;
    Object.assign(
      resumen.kpis,
      kpisSiHayDatos(a.hayDatos, {
        usuariosOrganicos: crearKpi(
          "Usuarios orgánicos",
          a.usuariosOrganicos,
          hayPrev ? p.usuariosOrganicos : null,
          "entero",
        ),
        sesionesOrganicas: crearKpi(
          "Sesiones orgánicas",
          a.sesionesOrganicas,
          hayPrev ? p.sesionesOrganicas : null,
          "entero",
        ),
      }),
    );
    resumen.evolucion.push(
      ...evolucionSesiones(ga4, meses).filter((s) => s.clave === "sesionesOrganicas"),
    );
  }

  if (geo) {
    const a = indicadoresGeo(geo, periodo.desde, periodo.hasta);
    const p = indicadoresGeo(geo, periodo.anteriorDesde, periodo.anteriorHasta);
    resumen.kpis.visibilidadIa = kpiSiHayDatos(
      a.hayDatos,
      crearKpi("Visibilidad en IA", a.visibilidad, p.hayDatos ? p.visibilidad : null, "porcentaje"),
    );
    resumen.evolucion.push(evolucionVisibilidad(geo, meses));
  }

  return TableroCliente.parse({
    cliente: entrada.cliente,
    periodo,
    actualizacion: { ...entrada.actualizacion, metaAds: entrada.actualizacion.metaAds ?? null },
    resumen,
    seo: gsc ? construirSeo(gsc, periodo, meses) : null,
    trafico: ga4 ? construirTrafico(ga4, periodo, meses) : null,
    tendencias: trends ? construirTendencias(trends) : null,
    geo: geo ? construirGeo(geo, periodo, meses) : null,
    anuncios: metaAds ? construirAnuncios(metaAds, periodo, meses) : null,
    esDemo: entrada.esDemo,
  });
}
