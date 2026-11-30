import {
  TableroCliente,
  type GeoSnapshot,
  type MetaAdsSnapshot,
  type Ga4Snapshot,
  type GscSnapshot,
  type PresetPeriodo,
  type SeleccionPeriodo,
  type TrendsSnapshot,
} from "@/lib/contracts";
import { limitesDelPeriodo, resolverPeriodo, ultimosMeses } from "./periodos";
import { construirAnuncios } from "./tablero-anuncios";
import { construirGeo, evolucionVisibilidad } from "./tablero-geo";
import { grupoAnuncios, grupoEcommerce, grupoSeo, grupoTrafico } from "./tablero-resumen";
import { construirSeo, evolucionGsc } from "./tablero-seo";
import { construirTendencias } from "./tablero-tendencias";
import { construirTrafico, evolucionSesiones } from "./tablero-trafico";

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
  /** Preset del filtro global de fechas; por defecto PRESET_POR_DEFECTO ("28d"). */
  preset?: PresetPeriodo;
  /** Selección del filtro global (preset o rango personalizado); tiene prioridad sobre `preset`. */
  seleccion?: SeleccionPeriodo;
}

/**
 * Calcula el tablero de un cliente a partir de los snapshots (función pura, sin I/O).
 *
 * - Periodo: `seleccion` (o `preset`) vía resolverPeriodo; un rango personalizado se recorta a `limitesPeriodo`; termina AYER en la zona de la agencia.
 *   Series mensuales: últimos 12 meses con el mes en curso (parcial).
 * - Resumen: siempre los cuatro grupos (anuncios, trafico, ecommerce, seo) en ese orden; una fuente
 *   ausente deja su grupo con `conectado: false` y KPIs vacíos. Una fuente ausente deja su
 *   sección propia en null.
 * - Valida la salida contra el contrato antes de devolverla.
 */
export function construirTablero(entrada: EntradaTablero): TableroCliente {
  const { gsc, ga4, trends, geo, metaAds } = entrada.snapshots;
  const seleccion: SeleccionPeriodo | undefined =
    entrada.seleccion ?? (entrada.preset ? { tipo: "preset", preset: entrada.preset } : undefined);
  const periodo = resolverPeriodo(entrada.ahora, seleccion);
  const meses = ultimosMeses(entrada.ahora, 12);

  const anuncios = metaAds ? construirAnuncios(metaAds, periodo, meses) : null;
  const trafico = ga4 ? construirTrafico(ga4, periodo, meses) : null;

  const evolucion: ReturnType<typeof evolucionGsc> = [];
  if (gsc) evolucion.push(...evolucionGsc(gsc, meses).filter((s) => s.clave !== "posicion"));
  if (ga4) {
    evolucion.push(...evolucionSesiones(ga4, meses).filter((s) => s.clave === "sesionesOrganicas"));
  }
  if (geo) evolucion.push(evolucionVisibilidad(geo, meses));

  return TableroCliente.parse({
    cliente: entrada.cliente,
    periodo,
    limitesPeriodo: limitesDelPeriodo(entrada.ahora),
    actualizacion: { ...entrada.actualizacion, metaAds: entrada.actualizacion.metaAds ?? null },
    resumen: {
      grupos: [
        grupoAnuncios(metaAds, anuncios, periodo),
        grupoTrafico(ga4, trafico, periodo),
        grupoEcommerce(ga4, trafico, periodo),
        grupoSeo(gsc, periodo),
      ],
      evolucion,
    },
    seo: gsc ? construirSeo(gsc, periodo, meses) : null,
    trafico,
    tendencias: trends ? construirTendencias(trends) : null,
    geo: geo ? construirGeo(geo, periodo, meses) : null,
    anuncios,
    esDemo: entrada.esDemo,
  });
}
