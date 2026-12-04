import type {
  CampanaAnuncios,
  FilaAnuncio,
  Kpi,
  MetaAdsFilaDiaria,
  MetaAdsSnapshot,
  MetaAnuncioDiario,
  MotivoSinTablaAnuncios,
  PeriodoComparado,
  RangoFechas,
  SeccionAnunciosCompleta,
  TotalesCampanas,
  VariacionAnuncio,
} from "@/lib/contracts";
import { MAX_DIAS_RANGO_ANUNCIOS, diasInclusive } from "@/lib/contracts";
import {
  crearKpi,
  dividir,
  conAproximado,
  estimarNoSumableDetalle,
  kpisSiHayDatos,
  porDescYTexto,
  serieMensual,
  suma,
  variacion,
} from "./kpi";
import { enRango } from "./periodos";
import { resultadoDeIndicador } from "./resultados-meta";

/** Anuncios completo (todos los KPIs, evolución y campañas): lo que calcula construirAnuncios. */
export type SeccionAnunciosCalculada = SeccionAnunciosCompleta;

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
  return alcanceEnRangoDetalle(meta, desde, hasta).valor;
}

/** Como `alcanceEnRango`, e indica si el valor es exacto (true) o estimado (false). */
export function alcanceEnRangoDetalle(
  meta: MetaAdsSnapshot,
  desde: string,
  hasta: string,
): { valor: number; exacto: boolean } {
  const impresiones = (d: string, h: string) =>
    suma(filasMetaEnRango(meta, d, h).map((f) => f.impresiones));
  const cota = suma(filasMetaEnRango(meta, desde, hasta).map((f) => f.alcance));
  return estimarNoSumableDetalle(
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
  clics: number;
  visitasPerfilInstagram: number;
  visitasPaginaDestino: number;
  resultados: number;
}

function sumar(filas: readonly MetaAdsFilaDiaria[]): Totales {
  return {
    gasto: suma(filas.map((f) => f.gasto)),
    impresiones: suma(filas.map((f) => f.impresiones)),
    clicsEnlace: suma(filas.map((f) => f.clicsEnlace)),
    compras: suma(filas.map((f) => f.compras)),
    valorCompras: suma(filas.map((f) => f.valorCompras)),
    clics: suma(filas.map((f) => f.clics)),
    visitasPerfilInstagram: suma(filas.map((f) => f.visitasPerfilInstagram)),
    visitasPaginaDestino: suma(filas.map((f) => f.visitasPaginaDestino)),
    resultados: suma(filas.map((f) => f.resultados)),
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

const MAX_CAMPANAS = 100;

/** Resultado dominante: tipo no vacío más frecuente (por filas); desempate por más resultados y luego por texto. */
function resultadoDominante(filas: readonly MetaAdsFilaDiaria[]): CampanaAnuncios["resultado"] {
  const porTipo = new Map<string, { filas: number; resultados: number }>();
  for (const f of filas) {
    if (f.tipoResultado === "") continue;
    const acc = porTipo.get(f.tipoResultado) ?? { filas: 0, resultados: 0 };
    acc.filas += 1;
    acc.resultados += f.resultados;
    porTipo.set(f.tipoResultado, acc);
  }
  const ordenados = [...porTipo].sort(
    ([ta, a], [tb, b]) =>
      b.filas - a.filas || b.resultados - a.resultados || (ta < tb ? -1 : ta > tb ? 1 : 0),
  );
  const primero = ordenados[0];
  return primero ? resultadoDeIndicador(primero[0]) : null;
}

/**
 * Tabla de campañas (periodo actual) y su fila de totales. Filas: campañas con actividad más las
 * no archivadas de la cuenta (a cero); orden gasto desc y nombre; máximo 100. El alcance por
 * campaña solo se usa si el rango coincide exactamente con el periodo (nunca se suman alcances).
 * Si una campaña cambia de tipo de resultado dentro del periodo, se suman todos sus resultados con
 * la etiqueta dominante (caso raro, aceptado).
 */
function construirTablaCampanas(
  meta: MetaAdsSnapshot,
  periodo: PeriodoComparado,
  filasA: readonly MetaAdsFilaDiaria[],
): { campanas: CampanaAnuncios[]; totalesCampanas: TotalesCampanas } {
  const porCampana = new Map<string, MetaAdsFilaDiaria[]>();
  for (const f of filasA) {
    const lista = porCampana.get(f.campanaId);
    if (lista) lista.push(f);
    else porCampana.set(f.campanaId, [f]);
  }
  const infoPorId = new Map(meta.campanas.map((c) => [c.campanaId, c]));
  for (const c of meta.campanas) {
    if (c.estado !== "archivada" && !porCampana.has(c.campanaId)) porCampana.set(c.campanaId, []);
  }

  const filasTabla = [...porCampana].map(([campanaId, filas]) => {
    const info = infoPorId.get(campanaId);
    // Nombre y objetivo de la fila más reciente (fecha + campaña es único en el contrato).
    const reciente = filas.length > 0 ? filas.reduce((x, y) => (y.fecha > x.fecha ? y : x)) : null;
    const t = sumar(filas);
    const r = ratios(t);
    const alcance =
      meta.alcancePorCampana.find(
        (x) => x.campanaId === campanaId && x.desde === periodo.desde && x.hasta === periodo.hasta,
      )?.alcance ?? null;
    const resultado = resultadoDominante(filas);
    const campana: CampanaAnuncios = {
      campanaId,
      campana: info?.nombre ?? reciente?.campana ?? "",
      objetivo: reciente?.objetivo ?? "",
      estado: info?.estado ?? null,
      presupuesto: info?.presupuesto ?? null,
      resultado,
      resultados: t.resultados,
      costePorResultado: ratio(t.gasto, t.resultados),
      tasaResultados: resultado ? ratio(t.resultados, t.impresiones) : null,
      gasto: t.gasto,
      impresiones: t.impresiones,
      alcance,
      clics: t.clics,
      clicsEnlace: t.clicsEnlace,
      ctrTodos: ratio(t.clics, t.impresiones),
      ctr: r.ctr,
      visitasPerfilInstagram: t.visitasPerfilInstagram,
      visitasPaginaDestino: t.visitasPaginaDestino,
      compras: t.compras,
      valorCompras: t.valorCompras,
      roas: r.roas,
      costePorCompra: r.costePorCompra,
    };
    return campana;
  });
  const ordenadas = filasTabla.sort(
    activasPrimero(
      porDescYTexto(
        (c) => c.gasto,
        (c) => c.campana,
      ),
    ),
  );
  const campanas = ordenadas.slice(0, MAX_CAMPANAS);

  // Totales sobre TODAS las campañas del periodo (no solo las mostradas).
  const total = sumar(filasA);
  const conResultado = ordenadas.filter((c) => c.resultado !== null);
  const etiquetas = new Set(conResultado.map((c) => c.resultado!.etiqueta));
  const unica = etiquetas.size === 1;
  const mixto = etiquetas.size > 1;
  const sumaResultados = suma(conResultado.map((c) => c.resultados));
  const gastoConResultado = suma(conResultado.map((c) => c.gasto));
  const exacta = meta.alcancePorRango.find(
    (r) => r.desde === periodo.desde && r.hasta === periodo.hasta,
  );

  return {
    campanas,
    totalesCampanas: {
      numeroCampanas: ordenadas.length,
      mixto,
      resultado: unica ? conResultado[0]!.resultado : null,
      resultados: unica ? sumaResultados : null,
      costePorResultado: unica ? ratio(gastoConResultado, sumaResultados) : null,
      gasto: total.gasto,
      impresiones: total.impresiones,
      alcance: exacta?.alcance ?? null,
      clics: total.clics,
      clicsEnlace: total.clicsEnlace,
      ctrTodos: ratio(total.clics, total.impresiones),
      visitasPerfilInstagram: total.visitasPerfilInstagram,
      visitasPaginaDestino: total.visitasPaginaDestino,
    },
  };
}

const MAX_ANUNCIOS = 100;

interface TotalesAnuncio {
  gasto: number;
  impresiones: number;
  clicsEnlace: number;
  clics: number;
  compras: number;
  valorCompras: number;
  resultados: number;
}

const TOTALES_CERO: TotalesAnuncio = {
  gasto: 0,
  impresiones: 0,
  clicsEnlace: 0,
  clics: 0,
  compras: 0,
  valorCompras: 0,
  resultados: 0,
};

function sumarAnuncio(filas: readonly MetaAnuncioDiario[]): TotalesAnuncio {
  return {
    gasto: suma(filas.map((f) => f.gasto)),
    impresiones: suma(filas.map((f) => f.impresiones)),
    clicsEnlace: suma(filas.map((f) => f.clicsEnlace)),
    clics: suma(filas.map((f) => f.clics)),
    compras: suma(filas.map((f) => f.compras)),
    valorCompras: suma(filas.map((f) => f.valorCompras)),
    resultados: suma(filas.map((f) => f.resultados)),
  };
}

/** Agrupa por anuncio las filas del diario con fecha en [desde, hasta]. */
function diarioPorAnuncio(
  meta: MetaAdsSnapshot,
  desde: string,
  hasta: string,
): Map<string, MetaAnuncioDiario[]> {
  const mapa = new Map<string, MetaAnuncioDiario[]>();
  for (const f of meta.anunciosDiario) {
    if (!enRango(f.fecha, desde, hasta)) continue;
    const lista = mapa.get(f.anuncioId);
    if (lista) lista.push(f);
    else mapa.set(f.anuncioId, [f]);
  }
  return mapa;
}

/** true si [desde, hasta] está entero dentro de la cobertura del diario por anuncio. */
function dentroDeCobertura(meta: MetaAdsSnapshot, desde: string, hasta: string): boolean {
  const c = meta.coberturaAnunciosDiario;
  return c !== null && desde >= c.desde && hasta <= c.hasta;
}

function porFechaDesc(filas: readonly MetaAnuncioDiario[]): MetaAnuncioDiario[] {
  return [...filas].sort((x, y) => (x.fecha < y.fecha ? 1 : x.fecha > y.fecha ? -1 : 0));
}

/** Variación de un ratio: null si el ratio falta en alguno de los dos periodos. */
function variacionRatio(actual: number | null, anterior: number | null): number | null {
  return actual === null || anterior === null ? null : variacion(actual, anterior);
}

/** Tipo de resultado de la fila más reciente con indicador no vacío ("" si no hay). */
function tipoResultadoReciente(filasRecientesPrimero: readonly MetaAnuncioDiario[]): string {
  return filasRecientesPrimero.find((f) => f.tipoResultado !== "")?.tipoResultado ?? "";
}

function variacionAnuncio(
  a: TotalesAnuncio,
  p: TotalesAnuncio,
  tipoActual: string,
  tipoAnterior: string,
): VariacionAnuncio {
  // Resultados de tipos distintos (o desconocidos) no son comparables.
  const mismoTipo = tipoActual !== "" && tipoActual === tipoAnterior;
  return {
    resultados: mismoTipo ? variacion(a.resultados, p.resultados) : null,
    costePorResultado: mismoTipo
      ? variacionRatio(ratio(a.gasto, a.resultados), ratio(p.gasto, p.resultados))
      : null,
    gasto: variacion(a.gasto, p.gasto),
    impresiones: variacion(a.impresiones, p.impresiones),
    clicsEnlace: variacion(a.clicsEnlace, p.clicsEnlace),
    ctr: variacionRatio(ratio(a.clicsEnlace, a.impresiones), ratio(p.clicsEnlace, p.impresiones)),
    compras: variacion(a.compras, p.compras),
    valorCompras: variacion(a.valorCompras, p.valorCompras),
    roas: variacionRatio(ratio(a.valorCompras, a.gasto), ratio(p.valorCompras, p.gasto)),
  };
}

export type TablaAnuncios = {
  tablaAnuncios: FilaAnuncio[];
  tablaAnunciosDisponible: boolean;
  /** Solo si no hay tabla. */
  motivoSinTablaAnuncios?: MotivoSinTablaAnuncios;
  coberturaAnunciosDiario: RangoFechas | null;
};

/**
 * Tabla de anuncios del periodo actual (máx. 100; activas primero, luego gasto desc y nombre;
 * solo filas con impresiones > 0 o gasto > 0).
 *
 * 1. Rango personalizado (`personalizado` true): se reconstruye sumando `meta.anunciosDiario`.
 *    Sin tabla si dura más de MAX_DIAS_RANGO_ANUNCIOS días (`rango_largo`), no hay diario
 *    (`sin_historico_diario`) o el rango no cae entero en la cobertura (`fuera_de_cobertura`).
 *    El alcance es null (nunca se suman alcances diarios). Nombre y conjunto salen de la fila
 *    más reciente del anuncio; tipo de resultado, de la fila más reciente con indicador.
 * 2. Preset: toma las entradas de `meta.anunciosPorRango` con desde/hasta idénticos (alcance
 *    exacto). `tablaAnunciosDisponible` es true si hay alguna, o si el snapshot pidió ese rango
 *    por campaña (`alcancePorCampana`; un preset sin anuncios activos da tabla vacía). Si no se
 *    pidió: `sin_sincronizar`.
 *
 * Variación (presets y personalizado): si el periodo anterior está entero dentro de la
 * cobertura del diario, cada fila lleva `variacion` = (actual − anterior) / anterior (null si
 * el anterior es 0; en ratios, se comparan los ratios de cada periodo). Si no está cubierto:
 * `variacion: null` en todas las filas. En presets el valor actual sale de anunciosPorRango y
 * el anterior de la suma del diario (pueden diferir un poco por la reatribución de Meta).
 * `resultados` y `costePorResultado` solo se comparan si el tipo de resultado coincide (el del
 * anterior: fila más reciente con indicador no vacío); si difiere o alguno es "", van null.
 */
export function construirTablaAnuncios(
  meta: MetaAdsSnapshot,
  periodo: PeriodoComparado,
): TablaAnuncios {
  const cobertura = meta.coberturaAnunciosDiario;
  const sinTabla = (motivo: MotivoSinTablaAnuncios): TablaAnuncios => ({
    tablaAnuncios: [],
    tablaAnunciosDisponible: false,
    motivoSinTablaAnuncios: motivo,
    coberturaAnunciosDiario: cobertura,
  });
  const personalizado = periodo.personalizado === true;

  if (personalizado) {
    if (diasInclusive(periodo.desde, periodo.hasta) > MAX_DIAS_RANGO_ANUNCIOS)
      return sinTabla("rango_largo");
    if (cobertura === null) return sinTabla("sin_historico_diario");
    if (!dentroDeCobertura(meta, periodo.desde, periodo.hasta))
      return sinTabla("fuera_de_cobertura");
  }

  const mismoRango = (r: { desde: string; hasta: string }) =>
    r.desde === periodo.desde && r.hasta === periodo.hasta;
  const delRango = meta.anunciosPorRango.filter(mismoRango);
  if (!personalizado) {
    const esPreset = periodo.preset !== undefined;
    const disponible = delRango.length > 0 || (esPreset && meta.alcancePorCampana.some(mismoRango));
    if (!disponible) return sinTabla("sin_sincronizar");
  }

  const campanas = new Map(meta.campanas.map((c) => [c.campanaId, c.nombre]));
  const info = new Map(meta.anuncios.map((x) => [x.anuncioId, x]));
  const anterior = dentroDeCobertura(meta, periodo.anteriorDesde, periodo.anteriorHasta)
    ? diarioPorAnuncio(meta, periodo.anteriorDesde, periodo.anteriorHasta)
    : null;

  interface Base {
    anuncioId: string;
    anuncio: string;
    conjunto: string;
    campanaId: string;
    tipoResultado: string;
    alcance: number | null;
    t: TotalesAnuncio;
  }
  let bases: Base[];
  if (personalizado) {
    bases = [...diarioPorAnuncio(meta, periodo.desde, periodo.hasta)].map(([anuncioId, filas]) => {
      const recientesPrimero = porFechaDesc(filas);
      const reciente = recientesPrimero[0]!;
      return {
        anuncioId,
        anuncio: reciente.anuncio,
        conjunto: reciente.conjunto,
        campanaId: reciente.campanaId,
        tipoResultado: tipoResultadoReciente(recientesPrimero),
        alcance: null,
        t: sumarAnuncio(filas),
      };
    });
  } else {
    bases = delRango.map((a) => ({
      anuncioId: a.anuncioId,
      anuncio: a.anuncio,
      conjunto: a.conjunto,
      campanaId: a.campanaId,
      tipoResultado: a.tipoResultado,
      alcance: a.alcance,
      t: {
        gasto: a.gasto,
        impresiones: a.impresiones,
        clicsEnlace: a.clicsEnlace,
        clics: a.clics,
        compras: a.compras,
        valorCompras: a.valorCompras,
        resultados: a.resultados,
      },
    }));
  }

  const filas = bases
    .filter((b) => b.t.impresiones > 0 || b.t.gasto > 0)
    .map((b): FilaAnuncio => {
      const datos = info.get(b.anuncioId);
      const t = b.t;
      const previas = anterior?.get(b.anuncioId);
      return {
        anuncioId: b.anuncioId,
        anuncio: b.anuncio,
        conjunto: b.conjunto,
        campanaId: b.campanaId,
        campana: campanas.get(b.campanaId) ?? "",
        estado: datos?.estado ?? null,
        miniatura: datos?.miniatura ?? null,
        miniaturaGrande: datos?.miniaturaGrande ?? null,
        enlaces: datos?.enlaces ?? { instagram: null, facebook: null, vistaPrevia: null },
        resultado: b.tipoResultado !== "" ? resultadoDeIndicador(b.tipoResultado) : null,
        resultados: t.resultados,
        costePorResultado: ratio(t.gasto, t.resultados),
        gasto: t.gasto,
        impresiones: t.impresiones,
        alcance: b.alcance,
        clicsEnlace: t.clicsEnlace,
        ctr: ratio(t.clicsEnlace, t.impresiones),
        compras: t.compras,
        valorCompras: t.valorCompras,
        roas: ratio(t.valorCompras, t.gasto),
        variacion: anterior
          ? variacionAnuncio(
              t,
              previas ? sumarAnuncio(previas) : TOTALES_CERO,
              b.tipoResultado,
              tipoResultadoReciente(porFechaDesc(previas ?? [])),
            )
          : null,
      };
    })
    .sort(
      activasPrimero(
        porDescYTexto(
          (f) => f.gasto,
          (f) => f.anuncio,
        ),
      ),
    );
  return {
    tablaAnuncios: filas.slice(0, MAX_ANUNCIOS),
    tablaAnunciosDisponible: true,
    coberturaAnunciosDiario: cobertura,
  };
}

/**
 * Sección "Anuncios" (Meta Ads). KPI anterior null si no hay filas en el periodo anterior o
 * este empieza antes de `meta.desde`. En los ratios, si el divisor del periodo actual o del
 * anterior es 0, el valor es 0 y la variación null (se pasa anterior null para no inventar -100%).
 * Si el periodo ACTUAL no tiene filas (sync retrasada), todos los KPI van con `sinDato`.
 * Evolución: solo meses con cobertura. Campañas: ver `construirTablaCampanas`.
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

  const alcanceA = alcanceEnRangoDetalle(meta, periodo.desde, periodo.hasta);
  const alcanceP = alcanceEnRangoDetalle(meta, periodo.anteriorDesde, periodo.anteriorHasta);
  const kpiAlcance = crearKpi("Alcance", alcanceA.valor, prev(alcanceP.valor), "entero");
  const alcanceAproximado = !alcanceA.exacto || (kpiAlcance.anterior !== null && !alcanceP.exacto);

  const cubiertos = mesesMetaCubiertos(meta, meses);
  const mensual = (
    clave: string,
    etiqueta: string,
    formato: Kpi["formato"],
    f: (t: Totales) => number,
  ) => serieMensual(clave, etiqueta, formato, cubiertos, meta.filas, (m) => f(sumar(m)));

  const { campanas, totalesCampanas } = construirTablaCampanas(meta, periodo, filasA);

  return {
    moneda: meta.moneda,
    kpis: kpisSiHayDatos(filasA.length > 0, {
      gasto: crearKpi("Gasto", a.gasto, prev(p.gasto), "moneda"),
      impresiones: crearKpi("Impresiones", a.impresiones, prev(p.impresiones), "entero"),
      alcance: conAproximado(kpiAlcance, alcanceAproximado),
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
    totalesCampanas,
    presupuestoVisible: true,
    ...construirTablaAnuncios(meta, periodo),
  };
} /**
 * Comparador: primero lo ACTIVO (estado "activa") y, dentro de cada grupo, `resto`. Lo usan las
 * tablas de campañas y de anuncios (el corte de 100 se aplica después: una activa con poco
 * gasto entra antes que una pausada con mucho).
 */
export function activasPrimero<T extends { estado?: string | null }>(
  resto: (a: T, b: T) => number,
): (a: T, b: T) => number {
  const rango = (t: T) => (t.estado === "activa" ? 0 : 1);
  return (a, b) => rango(a) - rango(b) || resto(a, b);
}
