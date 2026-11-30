import type {
  Kpi,
  MetaAdsFilaDiaria,
  MetaAdsSnapshot,
  PeriodoComparado,
  TableroCliente,
} from "@/lib/contracts";
import {
  crearKpi,
  dividir,
  estimarNoSumable,
  kpisSiHayDatos,
  porDescYTexto,
  serieMensual,
  suma,
} from "./kpi";
import { enRango } from "./periodos";

export type SeccionAnunciosCalculada = NonNullable<TableroCliente["anuncios"]>;

export function filasMetaEnRango(meta: MetaAdsSnapshot, desde: string, hasta: string) {
  return meta.filas.filter((f) => enRango(f.fecha, desde, hasta));
}

/** Un rango solo es comparable si empieza en o después de `meta.desde`. */
export function rangoMetaCubierto(meta: MetaAdsSnapshot, desde: string): boolean {
  return desde >= meta.desde;
}

/** Meses completos por cobertura (los que empiezan en o después de `meta.desde`). */
export function mesesMetaCubiertos(meta: MetaAdsSnapshot, meses: readonly string[]): string[] {
  return meses.filter((m) => `${m}-01` >= meta.desde);
}

/**
 * El alcance NO es sumable: exacto si hay entrada en `alcancePorRango` con el mismo rango; si
 * no, se escala la entrada que más solape (ver `estimarNoSumable`) por las impresiones, acotado
 * por la suma de alcances de las filas. Sin solape: alcance del snapshot completo (exacto si
 * viene en `alcancePorRango`, si no la suma de alcances de las filas) por cuota de impresiones.
 */
export function alcanceEnRango(meta: MetaAdsSnapshot, desde: string, hasta: string): number {
  const impresiones = (d: string, h: string) =>
    suma(filasMetaEnRango(meta, d, h).map((f) => f.impresiones));
  const cota = suma(filasMetaEnRango(meta, desde, hasta).map((f) => f.alcance));
  return estimarNoSumable(
    desde,
    hasta,
    meta.alcancePorRango.map((r) => ({ desde: r.desde, hasta: r.hasta, valor: r.alcance })),
    impresiones,
    cota,
    () => {
      const total =
        meta.alcancePorRango.find((r) => r.desde === meta.desde && r.hasta === meta.hasta)
          ?.alcance ?? suma(meta.filas.map((f) => f.alcance));
      const estimado = Math.round(
        total * dividir(impresiones(desde, hasta), impresiones(meta.desde, meta.hasta)),
      );
      return Math.min(estimado, cota);
    },
  );
}

interface Totales {
  gasto: number;
  impresiones: number;
  clicsEnlace: number;
  compras: number;
  valorCompras: number;
}

function sumar(filas: readonly MetaAdsFilaDiaria[]): Totales {
  return {
    gasto: suma(filas.map((f) => f.gasto)),
    impresiones: suma(filas.map((f) => f.impresiones)),
    clicsEnlace: suma(filas.map((f) => f.clicsEnlace)),
    compras: suma(filas.map((f) => f.compras)),
    valorCompras: suma(filas.map((f) => f.valorCompras)),
  };
}

/** Cociente o null si el divisor es 0. */
function ratio(a: number, b: number): number | null {
  return b > 0 ? a / b : null;
}

function ratios(t: Totales) {
  return {
    ctr: ratio(t.clicsEnlace, t.impresiones),
    cpc: ratio(t.gasto, t.clicsEnlace),
    cpm: t.impresiones > 0 ? (t.gasto / t.impresiones) * 1000 : null,
    roas: ratio(t.valorCompras, t.gasto),
    costePorCompra: ratio(t.gasto, t.compras),
  };
}

/**
 * Sección "Anuncios" (Meta Ads). KPI anterior null si no hay filas en el periodo anterior o
 * este empieza antes de `meta.desde`. En los ratios, si el divisor del periodo actual o del
 * anterior es 0, el valor es 0 y la variación null (se pasa anterior null para no inventar -100%).
 * Si el periodo ACTUAL no tiene filas (sync retrasada), todos los KPI van con `sinDato`.
 * Evolución: solo meses con cobertura. Campañas: periodo actual, top 20 por gasto.
 */
export function construirAnuncios(
  meta: MetaAdsSnapshot,
  periodo: PeriodoComparado,
  meses: readonly string[],
): SeccionAnunciosCalculada {
  const filasA = filasMetaEnRango(meta, periodo.desde, periodo.hasta);
  const filasP = filasMetaEnRango(meta, periodo.anteriorDesde, periodo.anteriorHasta);
  const a = sumar(filasA);
  const p = sumar(filasP);
  const hayPrev = filasP.length > 0 && rangoMetaCubierto(meta, periodo.anteriorDesde);
  const prev = (v: number): number | null => (hayPrev ? v : null);
  const ra = ratios(a);
  const rp = ratios(p);
  const kpiRatio = (
    etiqueta: string,
    k: keyof typeof ra,
    formato: Kpi["formato"],
    mejorSiBaja = false,
  ): Kpi => {
    const kpi = crearKpi(
      etiqueta,
      ra[k] ?? 0,
      hayPrev && ra[k] !== null ? rp[k] : null,
      formato,
      mejorSiBaja,
    );
    return ra[k] === null ? { ...kpi, sinDato: true } : kpi;
  };

  const alcanceA = alcanceEnRango(meta, periodo.desde, periodo.hasta);
  const alcanceP = alcanceEnRango(meta, periodo.anteriorDesde, periodo.anteriorHasta);

  const cubiertos = mesesMetaCubiertos(meta, meses);
  const mensual = (
    clave: string,
    etiqueta: string,
    formato: Kpi["formato"],
    f: (t: Totales) => number,
  ) => serieMensual(clave, etiqueta, formato, cubiertos, meta.filas, (m) => f(sumar(m)));

  const porCampana = new Map<string, MetaAdsFilaDiaria[]>();
  for (const f of filasA) {
    const lista = porCampana.get(f.campanaId);
    if (lista) lista.push(f);
    else porCampana.set(f.campanaId, [f]);
  }
  const campanas = [...porCampana]
    .map(([campanaId, filas]) => {
      // Nombre y objetivo de la fila más reciente (fecha + campaña es único en el contrato).
      const reciente = filas.reduce((x, y) => (y.fecha > x.fecha ? y : x));
      const t = sumar(filas);
      const r = ratios(t);
      return {
        campanaId,
        campana: reciente.campana,
        objetivo: reciente.objetivo,
        gasto: t.gasto,
        impresiones: t.impresiones,
        clicsEnlace: t.clicsEnlace,
        ctr: r.ctr,
        compras: t.compras,
        valorCompras: t.valorCompras,
        roas: r.roas,
        costePorCompra: r.costePorCompra,
      };
    })
    .sort(
      porDescYTexto(
        (c) => c.gasto,
        (c) => c.campana,
      ),
    )
    .slice(0, 20);

  return {
    moneda: meta.moneda,
    kpis: kpisSiHayDatos(filasA.length > 0, {
      gasto: crearKpi("Gasto", a.gasto, prev(p.gasto), "moneda"),
      impresiones: crearKpi("Impresiones", a.impresiones, prev(p.impresiones), "entero"),
      alcance: crearKpi("Alcance", alcanceA, prev(alcanceP), "entero"),
      clicsEnlace: crearKpi("Clics en el enlace", a.clicsEnlace, prev(p.clicsEnlace), "entero"),
      ctr: kpiRatio("CTR", "ctr", "porcentaje"),
      cpc: kpiRatio("CPC", "cpc", "moneda", true),
      cpm: kpiRatio("CPM", "cpm", "moneda", true),
      compras: crearKpi("Compras", a.compras, prev(p.compras), "decimal"),
      valorCompras: crearKpi("Valor de compras", a.valorCompras, prev(p.valorCompras), "moneda"),
      roas: kpiRatio("ROAS", "roas", "decimal"),
      costePorCompra: kpiRatio("Coste por compra", "costePorCompra", "moneda", true),
    }),
    evolucion: [
      mensual("gasto", "Gasto", "moneda", (t) => t.gasto),
      mensual("compras", "Compras", "decimal", (t) => t.compras),
      mensual("valorCompras", "Valor de compras", "moneda", (t) => t.valorCompras),
      mensual("roas", "ROAS", "decimal", (t) => dividir(t.valorCompras, t.gasto)),
    ],
    campanas,
  };
}
