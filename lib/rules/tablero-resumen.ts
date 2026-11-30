import type {
  GrupoResumen,
  Kpi,
  KpiResumen,
  MetaAdsSnapshot,
  PeriodoComparado,
  GscSnapshot,
  Ga4Snapshot,
} from "@/lib/contracts";
import { conAproximado, crearKpi, kpisSiHayDatos, kpiVacio } from "./kpi";
import { filasMetaEnRango, type SeccionAnunciosCalculada } from "./tablero-anuncios";
import { totalesGsc } from "./tablero-seo";
import { totalesGa4, type SeccionTraficoCalculada } from "./tablero-trafico";

/** Pone la clave estable a cada KPI del grupo, en el orden dado. */
function conClaves(kpis: Record<string, Kpi>): KpiResumen[] {
  return Object.entries(kpis).map(([clave, kpi]) => ({ ...kpi, clave }));
}

const TITULOS = {
  anuncios: "Anuncios (Meta Ads)",
  trafico: "Tráfico web (GA4)",
  ecommerce: "Ecommerce (GA4)",
  seo: "Posicionamiento en Google",
} as const;

/** Grupo "Anuncios (Meta Ads)": alcance, impresiones y clics en el enlace. */
export function grupoAnuncios(
  meta: MetaAdsSnapshot | undefined,
  anuncios: SeccionAnunciosCalculada | null,
  periodo: PeriodoComparado,
): GrupoResumen {
  if (!meta || !anuncios) {
    return {
      clave: "anuncios",
      titulo: TITULOS.anuncios,
      moneda: null,
      conectado: false,
      kpis: conClaves({
        alcance: kpiVacio("Alcance", "entero"),
        impresiones: kpiVacio("Impresiones", "entero"),
        clicsEnlace: kpiVacio("Clics en el enlace", "entero"),
      }),
    };
  }

  const filasA = filasMetaEnRango(meta, periodo.desde, periodo.hasta);
  const hayDatos = filasA.length > 0;

  const kpis = kpisSiHayDatos(hayDatos, {
    alcance: anuncios.kpis.alcance,
    impresiones: anuncios.kpis.impresiones,
    clicsEnlace: anuncios.kpis.clicsEnlace,
  });
  return {
    clave: "anuncios",
    titulo: TITULOS.anuncios,
    moneda: anuncios.moneda,
    conectado: true,
    kpis: conClaves(kpis),
  };
}

/** Grupo "Tráfico web (GA4)": usuarios, sesiones, usuarios nuevos y su parte orgánica. */
export function grupoTrafico(
  ga4: Ga4Snapshot | undefined,
  trafico: SeccionTraficoCalculada | null,
  periodo: PeriodoComparado,
): GrupoResumen {
  if (!ga4 || !trafico) {
    return {
      clave: "trafico",
      titulo: TITULOS.trafico,
      moneda: null,
      conectado: false,
      kpis: conClaves({
        usuarios: kpiVacio("Usuarios", "entero"),
        sesiones: kpiVacio("Sesiones", "entero"),
        usuariosNuevos: kpiVacio("Usuarios nuevos", "entero"),
        usuariosOrganicos: kpiVacio("Usuarios orgánicos", "entero"),
        sesionesOrganicas: kpiVacio("Sesiones orgánicas", "entero"),
      }),
    };
  }
  const a = totalesGa4(ga4, periodo.desde, periodo.hasta);
  const p = totalesGa4(ga4, periodo.anteriorDesde, periodo.anteriorHasta);
  const hayPrev = p.hayDatos && p.cubierto;
  const k = trafico.kpis;
  const kpis = kpisSiHayDatos(a.hayDatos, {
    usuarios: k.usuarios,
    sesiones: k.sesiones,
    usuariosNuevos: k.usuariosNuevos,
    usuariosOrganicos: conAproximado(
      crearKpi(
        "Usuarios orgánicos",
        a.usuariosOrganicos,
        hayPrev ? p.usuariosOrganicos : null,
        "entero",
      ),
      !a.usuariosOrganicosExacto || (hayPrev && !p.usuariosOrganicosExacto),
    ),
    sesionesOrganicas: k.sesionesOrganicas,
  });
  return {
    clave: "trafico",
    titulo: TITULOS.trafico,
    moneda: trafico.moneda,
    conectado: true,
    kpis: conClaves(kpis),
  };
}

/**
 * Grupo "Ecommerce (GA4)": embudo (vistas de producto, carrito, favoritos, checkout), compras,
 * ingresos y tasa de conversión. Un contador en 0 se queda en 0 (la agencia ve que falta
 * configurar el evento; lib/tablero.ts lo oculta al cliente).
 */
export function grupoEcommerce(
  ga4: Ga4Snapshot | undefined,
  trafico: SeccionTraficoCalculada | null,
  periodo: PeriodoComparado,
): GrupoResumen {
  if (!ga4 || !trafico) {
    return {
      clave: "ecommerce",
      titulo: TITULOS.ecommerce,
      moneda: null,
      conectado: false,
      kpis: conClaves({
        vistasProducto: kpiVacio("Vistas de producto", "entero"),
        agregadosCarrito: kpiVacio("Agregados al carrito", "entero"),
        agregadosFavoritos: kpiVacio("Agregados a favoritos", "entero"),
        iniciosCheckout: kpiVacio("Inicios de checkout", "entero"),
        compras: kpiVacio("Compras", "entero"),
        ingresos: kpiVacio("Ingresos", "moneda"),
        tasaConversion: kpiVacio("Tasa de conversión", "porcentaje"),
      }),
    };
  }
  const a = totalesGa4(ga4, periodo.desde, periodo.hasta);
  const k = trafico.kpis;
  const kpis = kpisSiHayDatos(a.hayDatos, {
    vistasProducto: k.vistasProducto,
    agregadosCarrito: k.agregadosCarrito,
    agregadosFavoritos: k.agregadosFavoritos,
    iniciosCheckout: k.iniciosCheckout,
    compras: k.compras,
    ingresos: k.ingresos,
    tasaConversion: k.tasaConversion,
  });
  return {
    clave: "ecommerce",
    titulo: TITULOS.ecommerce,
    moneda: trafico.moneda,
    conectado: true,
    kpis: conClaves(kpis),
  };
}

/** Grupo "Posicionamiento en Google": clics orgánicos, impresiones, CTR y posición media. */
export function grupoSeo(gsc: GscSnapshot | undefined, periodo: PeriodoComparado): GrupoResumen {
  if (!gsc) {
    return {
      clave: "seo",
      titulo: TITULOS.seo,
      moneda: null,
      conectado: false,
      kpis: conClaves({
        clicsOrganicos: kpiVacio("Clics orgánicos", "entero"),
        impresiones: kpiVacio("Impresiones", "entero"),
        ctr: kpiVacio("CTR", "porcentaje"),
        posicionMedia: kpiVacio("Posición media", "posicion", true),
      }),
    };
  }
  const a = totalesGsc(gsc, periodo.desde, periodo.hasta);
  const p = totalesGsc(gsc, periodo.anteriorDesde, periodo.anteriorHasta);
  const prev = (k: "clics" | "impresiones" | "ctr" | "posicion") => (p.hayDatos ? p[k] : null);
  const kpis = kpisSiHayDatos(a.hayDatos, {
    clicsOrganicos: crearKpi("Clics orgánicos", a.clics, prev("clics"), "entero"),
    impresiones: crearKpi("Impresiones", a.impresiones, prev("impresiones"), "entero"),
    ctr: crearKpi("CTR", a.ctr, prev("ctr"), "porcentaje"),
    posicionMedia: crearKpi("Posición media", a.posicion, prev("posicion"), "posicion", true),
  });
  return {
    clave: "seo",
    titulo: TITULOS.seo,
    moneda: null,
    conectado: true,
    kpis: conClaves(kpis),
  };
}
