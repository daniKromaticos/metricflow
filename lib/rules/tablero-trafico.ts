import type { Ga4FilaDiaria, Ga4Snapshot, PeriodoComparado, TableroCliente } from "@/lib/contracts";
import { crearKpi, dividir, porDescYTexto, serieMensual, suma } from "./kpi";
import { enRango } from "./periodos";

export type SeccionTraficoCalculada = NonNullable<TableroCliente["trafico"]>;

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
 * usuarios distintos hubo en un rango. Reglas:
 * - Si el rango pedido coincide con el del snapshot y no se filtra por canal, se usa
 *   `usuariosActivosTotales` (exacto).
 * - Si no (snapshot largo de 12 meses, o solo orgánico), se ESTIMA repartiendo
 *   `usuariosActivosTotales` en proporción a las sesiones del rango sobre las del snapshot,
 *   limitado por la suma diaria de usuarios activos (cota superior real). Sumar usuarios
 *   diarios sobrestimaría porque un usuario recurrente cuenta cada día; la estimación
 *   proporcional es menos sesgada y estable. Consecuencia: la variación de usuarios sigue de
 *   cerca la de sesiones. La fuente debería pedir a GA4 el total exacto de cada periodo.
 */
export function usuariosEnRango(
  ga4: Ga4Snapshot,
  desde: string,
  hasta: string,
  soloOrganico = false,
): number {
  const filas = filasEnRango(ga4, desde, hasta, soloOrganico);
  if (!soloOrganico && desde === ga4.desde && hasta === ga4.hasta) {
    return ga4.usuariosActivosTotales;
  }
  const sesionesSnapshot = suma(ga4.filas.map((f) => f.sesiones));
  const sesionesRango = suma(filas.map((f) => f.sesiones));
  const estimado = Math.round(
    ga4.usuariosActivosTotales * dividir(sesionesRango, sesionesSnapshot),
  );
  return Math.min(estimado, suma(filas.map((f) => f.usuariosActivos)));
}

/** Totales de GA4 en un rango (usuarios según `usuariosEnRango`). */
export function totalesGa4(ga4: Ga4Snapshot, desde: string, hasta: string) {
  const filas = filasEnRango(ga4, desde, hasta);
  const organicas = filas.filter((f) => f.canal === CANAL_ORGANICO);
  const sesiones = suma(filas.map((f) => f.sesiones));
  return {
    hayDatos: filas.length > 0,
    sesiones,
    sesionesOrganicas: suma(organicas.map((f) => f.sesiones)),
    usuariosNuevos: suma(filas.map((f) => f.usuariosNuevos)),
    /** Tiempo medio por sesión = Σ tiempoInteraccionSeg / Σ sesiones. */
    tiempoMedio: dividir(suma(filas.map((f) => f.tiempoInteraccionSeg)), sesiones),
    conversiones: suma(filas.map((f) => f.eventosClave)),
    ingresos: suma(filas.map((f) => f.ingresos)),
    usuarios: usuariosEnRango(ga4, desde, hasta),
    usuariosOrganicos: usuariosEnRango(ga4, desde, hasta, true),
  };
}

/**
 * Sección "Tráfico web". Orgánico = canal "Organic Search". Conversiones = eventosClave.
 * Las páginas vienen de un informe del snapshot COMPLETO (no se pueden partir por periodo);
 * tiempo medio por página = tiempo de interacción / vistas.
 * El KPI "anterior" es null si no hay filas en el periodo anterior.
 */
export function construirTrafico(
  ga4: Ga4Snapshot,
  periodo: PeriodoComparado,
  meses: readonly string[],
): SeccionTraficoCalculada {
  const a = totalesGa4(ga4, periodo.desde, periodo.hasta);
  const p = totalesGa4(ga4, periodo.anteriorDesde, periodo.anteriorHasta);
  const prev = (k: Exclude<keyof typeof a, "hayDatos">): number | null =>
    p.hayDatos ? p[k] : null;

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

  const paginas = ga4.paginas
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
    kpis: {
      usuarios: crearKpi("Usuarios", a.usuarios, prev("usuarios"), "entero"),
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
    },
    evolucion: [
      ...evolucionSesiones(ga4, meses),
      serieMensual("conversiones", "Conversiones", "decimal", meses, ga4.filas, (m) =>
        suma(m.map((f) => f.eventosClave)),
      ),
      serieMensual("ingresos", "Ingresos", "moneda", meses, ga4.filas, (m) =>
        suma(m.map((f) => f.ingresos)),
      ),
    ],
    canales,
    paginas,
  };
}

/** Series mensuales de sesiones totales y orgánicas. */
export function evolucionSesiones(ga4: Ga4Snapshot, meses: readonly string[]) {
  return [
    serieMensual("sesiones", "Sesiones", "entero", meses, ga4.filas, (m) =>
      suma(m.map((f) => f.sesiones)),
    ),
    serieMensual("sesionesOrganicas", "Sesiones orgánicas", "entero", meses, ga4.filas, (m) =>
      suma(m.filter((f) => f.canal === CANAL_ORGANICO).map((f) => f.sesiones)),
    ),
  ];
}
