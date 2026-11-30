import type { GscFila, GscSnapshot, PalabraClave, PeriodoComparado } from "@/lib/contracts";
import type { TableroCliente } from "@/lib/contracts";
import {
  crearKpi,
  kpisSiHayDatos,
  ctr,
  posicionPonderada,
  porClicsImpresiones,
  serieMensual,
  suma,
  dividir,
} from "./kpi";
import { enRango } from "./periodos";

export type SeccionSeoCalculada = NonNullable<TableroCliente["seo"]>;

/** Totales de GSC en un rango, tomados de `totalesDiarios` (los totales REALES). */
export function totalesGsc(gsc: GscSnapshot, desde: string, hasta: string) {
  const dias = gsc.totalesDiarios.filter((d) => enRango(d.fecha, desde, hasta));
  const clics = suma(dias.map((d) => d.clics));
  const impresiones = suma(dias.map((d) => d.impresiones));
  return {
    hayDatos: dias.length > 0,
    clics,
    impresiones,
    ctr: ctr(clics, impresiones),
    /** Posición media agregada: ponderada por impresiones. */
    posicion: posicionPonderada(dias) ?? 0,
  };
}

interface Agregado {
  clics: number;
  impresiones: number;
  posicion: number;
}

/** Agrega filas: suma clics/impresiones y pondera la posición por impresiones. */
function agregar(filas: readonly GscFila[]): Agregado {
  return {
    clics: suma(filas.map((f) => f.clics)),
    impresiones: suma(filas.map((f) => f.impresiones)),
    posicion: posicionPonderada(filas) ?? 1,
  };
}

function agruparPor<T>(items: readonly T[], clave: (t: T) => string): Map<string, T[]> {
  const mapa = new Map<string, T[]>();
  for (const item of items) {
    const k = clave(item);
    const lista = mapa.get(k);
    if (lista) lista.push(item);
    else mapa.set(k, [item]);
  }
  return mapa;
}

function construirPalabras(
  actuales: readonly GscFila[],
  anteriores: readonly GscFila[],
  todas: readonly GscFila[],
  meses: readonly string[],
): PalabraClave[] {
  const anteriorPorConsulta = new Map<string, Agregado>();
  for (const [consulta, filas] of agruparPor(anteriores, (f) => f.consulta)) {
    anteriorPorConsulta.set(consulta, agregar(filas));
  }
  const historicoPorConsulta = agruparPor(todas, (f) => f.consulta);

  const palabras = [...agruparPor(actuales, (f) => f.consulta)].map(([consulta, filas]) => {
    const agg = agregar(filas);
    const previa = anteriorPorConsulta.get(consulta);

    const porUrl = [...agruparPor(filas, (f) => f.pagina)].map(([url, fs]) => ({
      url,
      ...agregar(fs),
    }));
    const urls = porUrl
      .sort(porClicsImpresiones((u) => u.url))
      .slice(0, 20)
      .map(({ url, clics, impresiones, posicion }) => ({ url, clics, impresiones, posicion }));

    const historico = historicoPorConsulta.get(consulta) ?? [];
    const serie = [
      serieMensual("clics", "Clics", "entero", meses, historico, (m) =>
        suma(m.map((f) => f.clics)),
      ),
      serieMensual("posicion", "Posición", "posicion", meses, historico, (m) =>
        m.length > 0 ? posicionPonderada(m) : null,
      ),
    ];

    return {
      consulta,
      clics: agg.clics,
      impresiones: agg.impresiones,
      ctr: ctr(agg.clics, agg.impresiones),
      posicion: agg.posicion,
      variacionPosicion: previa ? agg.posicion - previa.posicion : null,
      urlPrincipal: urls[0]?.url ?? null,
      serie,
      urls,
    };
  });

  return palabras.sort(porClicsImpresiones((p) => p.consulta)).slice(0, 50);
}

/**
 * Sección "Posicionamiento en Google". KPI de clics/impresiones/CTR/posición desde
 * `totalesDiarios` (reales); palabras, páginas, países y dispositivos desde `filas`
 * (que omiten consultas anonimizadas, por eso no suman igual que los totales).
 * Todos los rankings se ordenan por clics desc, impresiones desc y texto asc (determinista).
 */
export function construirSeo(
  gsc: GscSnapshot,
  periodo: PeriodoComparado,
  meses: readonly string[],
): SeccionSeoCalculada {
  const actual = totalesGsc(gsc, periodo.desde, periodo.hasta);
  const previo = totalesGsc(gsc, periodo.anteriorDesde, periodo.anteriorHasta);
  const hayPrevio = previo.hayDatos;

  const actuales = gsc.filas.filter((f) => enRango(f.fecha, periodo.desde, periodo.hasta));
  const anteriores = gsc.filas.filter((f) =>
    enRango(f.fecha, periodo.anteriorDesde, periodo.anteriorHasta),
  );

  const paginas = [...agruparPor(actuales, (f) => f.pagina)]
    .map(([url, fs]) => {
      const a = agregar(fs);
      return {
        url,
        clics: a.clics,
        impresiones: a.impresiones,
        ctr: ctr(a.clics, a.impresiones),
        posicion: a.posicion,
      };
    })
    .sort(porClicsImpresiones((p) => p.url))
    .slice(0, 20);

  const paises = [...agruparPor(actuales, (f) => f.pais)]
    .map(([pais, fs]) => ({
      pais,
      clics: suma(fs.map((f) => f.clics)),
      impresiones: suma(fs.map((f) => f.impresiones)),
    }))
    .sort(porClicsImpresiones((p) => p.pais))
    .slice(0, 10);

  const clicsTotalesFilas = suma(actuales.map((f) => f.clics));
  const dispositivos = [...agruparPor(actuales, (f) => f.dispositivo)]
    .map(([dispositivo, fs]) => {
      const clics = suma(fs.map((f) => f.clics));
      return {
        dispositivo: dispositivo as GscFila["dispositivo"],
        clics,
        impresiones: suma(fs.map((f) => f.impresiones)),
        proporcion: Math.min(1, dividir(clics, clicsTotalesFilas)),
      };
    })
    .sort(porClicsImpresiones((d) => d.dispositivo));

  return {
    kpis: kpisSiHayDatos(actual.hayDatos, {
      clics: crearKpi("Clics", actual.clics, hayPrevio ? previo.clics : null, "entero"),
      impresiones: crearKpi(
        "Impresiones",
        actual.impresiones,
        hayPrevio ? previo.impresiones : null,
        "entero",
      ),
      ctr: crearKpi("CTR", actual.ctr, hayPrevio ? previo.ctr : null, "porcentaje"),
      posicionMedia: crearKpi(
        "Posición media",
        actual.posicion,
        hayPrevio ? previo.posicion : null,
        "posicion",
        true,
      ),
    }),
    evolucion: evolucionGsc(gsc, meses),
    palabrasClave: construirPalabras(actuales, anteriores, gsc.filas, meses),
    paginas,
    paises,
    dispositivos,
  };
}

/** Series mensuales de clics, impresiones y posición desde los totales diarios. */
export function evolucionGsc(gsc: GscSnapshot, meses: readonly string[]) {
  return [
    serieMensual("clics", "Clics", "entero", meses, gsc.totalesDiarios, (m) =>
      suma(m.map((d) => d.clics)),
    ),
    serieMensual("impresiones", "Impresiones", "entero", meses, gsc.totalesDiarios, (m) =>
      suma(m.map((d) => d.impresiones)),
    ),
    serieMensual("posicion", "Posición media", "posicion", meses, gsc.totalesDiarios, (m) =>
      m.length > 0 ? posicionPonderada(m) : null,
    ),
  ];
}
