import type {
  FormatoValor,
  Ga4FilaDiaria,
  Ga4Snapshot,
  PeriodoComparado,
  SeccionTraficoCompleta,
} from "@/lib/contracts";
import {
  crearKpi,
  dividir,
  marcarSinDato,
  conAproximado,
  estimarNoSumableDetalle,
  kpisSiHayDatos,
  porDescYTexto,
  serieMensual,
  seriePeriodo,
  suma,
} from "./kpi";
import { enRango } from "./periodos";

export type SeccionTraficoCalculada = SeccionTraficoCompleta;

export const CANAL_ORGANICO = "Organic Search";

export function filasEnRango(
  ga4: Ga4Snapshot,
  desde: string,
  hasta: string,
  soloOrganico = false,
): Ga4FilaDiaria[] {
  return ga4.filas.filter(
    (f) => enRango(f.fecha, desde, hasta) && (!soloOrganico || f.canal === CANAL_ORGANICO),
  );
}

/**
 * Usuarios activos NO son sumables (ni entre días ni entre canales). Solo GA4 sabe cuántos
 * usuarios distintos hubo en un rango. Reglas, en orden:
 * 1. Si `usuariosPorRango` trae una entrada con desde/hasta EXACTAMENTE iguales al rango
 *    pedido, se usa (`usuariosActivos`, o `usuariosOrganicos` si `soloOrganico`): exacto.
 * 2. Si el rango coincide con el del snapshot y no se filtra por canal, se usa
 *    `usuariosActivosTotales` (exacto).
 * 3. Si no, se ESTIMA con `estimarNoSumable`: la entrada de `usuariosPorRango` que más solape
 *    con el rango, escalada por sesiones y acotada por la suma diaria de usuarios activos. Sin
 *    solape: `usuariosActivosTotales` repartido por cuota de sesiones del snapshot.
 */
export function usuariosEnRango(
  ga4: Ga4Snapshot,
  desde: string,
  hasta: string,
  soloOrganico = false,
): number {
  return usuariosEnRangoDetalle(ga4, desde, hasta, soloOrganico).valor;
}

/** Como `usuariosEnRango`, e indica si el valor es exacto (true) o estimado (false). */
export function usuariosEnRangoDetalle(
  ga4: Ga4Snapshot,
  desde: string,
  hasta: string,
  soloOrganico = false,
): { valor: number; exacto: boolean } {
  const exacto = ga4.usuariosPorRango?.find((r) => r.desde === desde && r.hasta === hasta);
  if (exacto) {
    return {
      valor: soloOrganico ? exacto.usuariosOrganicos : exacto.usuariosActivos,
      exacto: true,
    };
  }
  const filas = filasEnRango(ga4, desde, hasta, soloOrganico);
  if (!soloOrganico && desde === ga4.desde && hasta === ga4.hasta) {
    return { valor: ga4.usuariosActivosTotales, exacto: true };
  }
  const cota = suma(filas.map((f) => f.usuariosActivos));
  const sesiones = (d: string, h: string) =>
    suma(filasEnRango(ga4, d, h, soloOrganico).map((f) => f.sesiones));
  return estimarNoSumableDetalle(
    desde,
    hasta,
    (ga4.usuariosPorRango ?? []).map((r) => ({
      desde: r.desde,
      hasta: r.hasta,
      valor: soloOrganico ? r.usuariosOrganicos : r.usuariosActivos,
    })),
    sesiones,
    cota,
    () => {
      const estimado = Math.round(
        ga4.usuariosActivosTotales *
          dividir(suma(filas.map((f) => f.sesiones)), suma(ga4.filas.map((f) => f.sesiones))),
      );
      return Math.min(estimado, cota);
    },
  );
}

/**
 * Cobertura: el histórico del snapshot empieza en `ga4.desde`, que puede ser posterior al
 * inicio de las series del tablero. Un rango solo es comparable si empieza en o después de
 * `ga4.desde` (si no, está incompleto y no debe usarse como "periodo anterior").
 */
export function rangoCubierto(ga4: Ga4Snapshot, desde: string): boolean {
  return desde >= ga4.desde;
}

/**
 * Meses con datos completos por cobertura: los que empiezan en o después de `ga4.desde`.
 * Los anteriores, y el mes en que `ga4.desde` cae a mitad, se tratan como SIN DATO: no se
 * pintan (el contrato omite el punto en vez de pintar 0).
 */
export function mesesCubiertos(ga4: Ga4Snapshot, meses: readonly string[]): string[] {
  return meses.filter((m) => `${m}-01` >= ga4.desde);
}

/** Totales de GA4 en un rango (usuarios según `usuariosEnRango`). */
export function totalesGa4(ga4: Ga4Snapshot, desde: string, hasta: string) {
  const filas = filasEnRango(ga4, desde, hasta);
  const usuarios = usuariosEnRangoDetalle(ga4, desde, hasta);
  const usuariosOrganicos = usuariosEnRangoDetalle(ga4, desde, hasta, true);
  const organicas = filas.filter((f) => f.canal === CANAL_ORGANICO);
  const sesiones = suma(filas.map((f) => f.sesiones));
  return {
    hayDatos: filas.length > 0,
    /** Rango dentro del histórico (ver `rangoCubierto`). */
    cubierto: rangoCubierto(ga4, desde),
    sesiones,
    sesionesOrganicas: suma(organicas.map((f) => f.sesiones)),
    usuariosNuevos: suma(filas.map((f) => f.usuariosNuevos)),
    /** Tiempo medio por sesión = Σ tiempoInteraccionSeg / Σ sesiones. */
    tiempoMedio: dividir(suma(filas.map((f) => f.tiempoInteraccionSeg)), sesiones),
    conversiones: suma(filas.map((f) => f.eventosClave)),
    ingresos: suma(filas.map((f) => f.ingresos)),
    vistasProducto: suma(filas.map((f) => f.vistasProducto)),
    agregadosCarrito: suma(filas.map((f) => f.agregadosCarrito)),
    agregadosFavoritos: suma(filas.map((f) => f.agregadosFavoritos)),
    iniciosCheckout: suma(filas.map((f) => f.iniciosCheckout)),
    /** Compras completadas = Σ transacciones. */
    compras: suma(filas.map((f) => f.transacciones)),
    usuarios: usuarios.valor,
    usuariosOrganicos: usuariosOrganicos.valor,
    /** false si el valor de usuarios salió de una estimación y no de un total exacto. */
    usuariosExacto: usuarios.exacto,
    usuariosOrganicosExacto: usuariosOrganicos.exacto,
  };
}

/**
 * Las páginas son de UN rango (`rangoPaginas`, el de 28 días que pide la sincronización). Si
 * ese rango no es el periodo elegido no se muestran páginas de otro rango: lista vacía. Sin
 * `rangoPaginas` (fuente demo) son las del rango completo del snapshot y se usan tal cual.
 */
function paginasDelPeriodo(ga4: Ga4Snapshot, periodo: PeriodoComparado): Ga4Snapshot["paginas"] {
  const r = ga4.rangoPaginas;
  if (!r) return ga4.paginas;
  return r.desde === periodo.desde && r.hasta === periodo.hasta ? ga4.paginas : [];
}

/**
 * Sección "Tráfico web". Orgánico = canal "Organic Search". Conversiones = eventosClave.
 * Las páginas son las de `ga4.paginas`: un informe aparte que no se puede partir por periodo.
 * Solo se muestran si `ga4.rangoPaginas` coincide con el periodo actual (`paginasDelPeriodo`).
 * Tiempo medio por página = tiempo de interacción / vistas.
 * El KPI "anterior" es null si no hay filas en el periodo anterior o si este empieza antes de
 * `ga4.desde` (cobertura parcial: no se compara contra un periodo incompleto).
 * La evolución son series DENTRO del periodo (por día o por mes, ver `seriePeriodo`).
 */
export function construirTrafico(
  ga4: Ga4Snapshot,
  periodo: PeriodoComparado,
): SeccionTraficoCalculada {
  const a = totalesGa4(ga4, periodo.desde, periodo.hasta);
  const p = totalesGa4(ga4, periodo.anteriorDesde, periodo.anteriorHasta);
  /** Tasa de conversión = compras / sesiones; null (sin dato) si no hay sesiones. */
  const tasa = (t: typeof a): number | null => (t.sesiones > 0 ? t.compras / t.sesiones : null);
  const tasaActual = tasa(a);
  const tasaPrev = p.hayDatos && p.cubierto ? tasa(p) : null;
  const kpiTasa = crearKpi("Tasa de conversión", tasaActual ?? 0, tasaPrev, "porcentaje");
  const hayPrev = p.hayDatos && p.cubierto;
  const prev = (
    k: Exclude<
      keyof typeof a,
      "hayDatos" | "cubierto" | "usuariosExacto" | "usuariosOrganicosExacto"
    >,
  ): number | null => (hayPrev ? p[k] : null);

  /** Series dentro del periodo elegido (por día o por mes según su duración). */
  const serie = (
    clave: string,
    etiqueta: string,
    formato: FormatoValor,
    valorDe: (m: Ga4FilaDiaria[]) => number,
  ) =>
    seriePeriodo(
      clave,
      etiqueta,
      formato,
      ga4.filas,
      periodo.desde,
      periodo.hasta,
      { desde: ga4.desde, hasta: ga4.hasta },
      valorDe,
    );
  const filas = filasEnRango(ga4, periodo.desde, periodo.hasta);
  const porCanal = new Map<string, number>();
  for (const f of filas) porCanal.set(f.canal, (porCanal.get(f.canal) ?? 0) + f.sesiones);
  const canales = [...porCanal]
    .map(([canal, sesiones]) => ({
      canal,
      sesiones,
      proporcion: Math.min(1, dividir(sesiones, a.sesiones)),
    }))
    .sort(
      porDescYTexto(
        (c) => c.sesiones,
        (c) => c.canal,
      ),
    );

  const paginas = paginasDelPeriodo(ga4, periodo)
    .map((pg) => ({
      ruta: pg.ruta,
      titulo: pg.titulo,
      vistas: pg.vistas,
      usuarios: pg.usuariosActivos,
      tiempoMedioSeg: dividir(pg.tiempoInteraccionSeg, pg.vistas),
    }))
    .sort(
      porDescYTexto(
        (x) => x.vistas,
        (x) => x.ruta,
      ),
    )
    .slice(0, 20);

  return {
    moneda: ga4.moneda,
    kpis: kpisSiHayDatos(a.hayDatos, {
      usuarios: conAproximado(
        crearKpi("Usuarios", a.usuarios, prev("usuarios"), "entero"),
        !a.usuariosExacto || (hayPrev && !p.usuariosExacto),
      ),
      sesiones: crearKpi("Sesiones", a.sesiones, prev("sesiones"), "entero"),
      usuariosNuevos: crearKpi(
        "Usuarios nuevos",
        a.usuariosNuevos,
        prev("usuariosNuevos"),
        "entero",
      ),
      sesionesOrganicas: crearKpi(
        "Sesiones orgánicas",
        a.sesionesOrganicas,
        prev("sesionesOrganicas"),
        "entero",
      ),
      tiempoInteraccionMedio: crearKpi(
        "Tiempo de interacción medio",
        a.tiempoMedio,
        prev("tiempoMedio"),
        "duracion",
      ),
      conversiones: crearKpi("Conversiones", a.conversiones, prev("conversiones"), "decimal"),
      ingresos: crearKpi("Ingresos", a.ingresos, prev("ingresos"), "moneda"),
      vistasProducto: crearKpi(
        "Vistas de producto",
        a.vistasProducto,
        prev("vistasProducto"),
        "entero",
      ),
      agregadosCarrito: crearKpi(
        "Agregados al carrito",
        a.agregadosCarrito,
        prev("agregadosCarrito"),
        "entero",
      ),
      agregadosFavoritos: crearKpi(
        "Agregados a favoritos",
        a.agregadosFavoritos,
        prev("agregadosFavoritos"),
        "entero",
      ),
      iniciosCheckout: crearKpi(
        "Inicios de checkout",
        a.iniciosCheckout,
        prev("iniciosCheckout"),
        "entero",
      ),
      compras: crearKpi("Compras", a.compras, prev("compras"), "entero"),
      tasaConversion: tasaActual === null ? marcarSinDato(kpiTasa) : kpiTasa,
    }),
    evolucion: [
      serie("sesiones", "Sesiones", "entero", (m) => suma(m.map((f) => f.sesiones))),
      serie("sesionesOrganicas", "Sesiones orgánicas", "entero", (m) =>
        suma(m.filter((f) => f.canal === CANAL_ORGANICO).map((f) => f.sesiones)),
      ),
      serie("conversiones", "Conversiones", "decimal", (m) => suma(m.map((f) => f.eventosClave))),
      serie("ingresos", "Ingresos", "moneda", (m) => suma(m.map((f) => f.ingresos))),
    ],
    canales,
    paginas,
  };
}

/** Series mensuales de sesiones totales y orgánicas (sin los meses sin cobertura). */
export function evolucionSesiones(ga4: Ga4Snapshot, todosMeses: readonly string[]) {
  const meses = mesesCubiertos(ga4, todosMeses);
  return [
    serieMensual("sesiones", "Sesiones", "entero", meses, ga4.filas, (m) =>
      suma(m.map((f) => f.sesiones)),
    ),
    serieMensual("sesionesOrganicas", "Sesiones orgánicas", "entero", meses, ga4.filas, (m) =>
      suma(m.filter((f) => f.canal === CANAL_ORGANICO).map((f) => f.sesiones)),
    ),
  ];
}
