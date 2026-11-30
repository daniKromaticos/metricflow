import {
  GeoMotor,
  type GeoObservacion,
  type GeoSnapshot,
  type PeriodoComparado,
  type TableroCliente,
} from "@/lib/contracts";
import { crearKpi, dividir, kpisSiHayDatos, porDescYTexto, serieMensual, suma } from "./kpi";
import { enRango } from "./periodos";

export type SeccionGeoCalculada = NonNullable<TableroCliente["geo"]>;

const ORDEN_MOTORES = GeoMotor.options;

function motoresOrdenados(motores: Iterable<GeoMotor>): GeoMotor[] {
  const set = new Set(motores);
  return ORDEN_MOTORES.filter((m) => set.has(m));
}

/**
 * Indicadores de GEO en un rango (solo observaciones de ese rango):
 * - menciones = observaciones de la marca del cliente con `mencionada`;
 * - comoFuente = con `citadaComoFuente`;
 * - consultasConMarca = consultas distintas con mención;
 * - cuotaDeVoz = menciones del cliente / menciones de todas las marcas (0 si no hay);
 * - visibilidad = observaciones del cliente con mención / observaciones del cliente
 *   (0 si no hay). `hayDatos` indica si hubo observaciones del cliente.
 */
export function indicadoresGeo(geo: GeoSnapshot, desde: string, hasta: string) {
  const obs = geo.observaciones.filter((o) => enRango(o.fecha, desde, hasta));
  const delCliente = obs.filter((o) => o.marca === geo.marcaCliente);
  const conMencion = delCliente.filter((o) => o.mencionada);
  const mencionesTodas = obs.filter((o) => o.mencionada).length;
  return {
    obs,
    delCliente,
    conMencion,
    hayDatos: delCliente.length > 0,
    menciones: conMencion.length,
    comoFuente: delCliente.filter((o) => o.citadaComoFuente).length,
    consultasConMarca: new Set(conMencion.map((o) => o.consulta)).size,
    cuotaDeVoz: dividir(conMencion.length, mencionesTodas),
    visibilidad: dividir(conMencion.length, delCliente.length),
  };
}

/** Serie mensual de visibilidad (0..1); omite meses sin observaciones del cliente. */
export function evolucionVisibilidad(geo: GeoSnapshot, meses: readonly string[]) {
  const delCliente = geo.observaciones.filter((o) => o.marca === geo.marcaCliente);
  return serieMensual("visibilidadIa", "Visibilidad en IA", "porcentaje", meses, delCliente, (m) =>
    m.length > 0 ? m.filter((o) => o.mencionada).length / m.length : null,
  );
}

/**
 * Sección GEO. Todo se calcula solo con observaciones del periodo actual (la evolución
 * mensual usa todo el snapshot). El KPI "anterior" es null si no hay observaciones del
 * cliente en el periodo anterior.
 */
export function construirGeo(
  geo: GeoSnapshot,
  periodo: PeriodoComparado,
  meses: readonly string[],
): SeccionGeoCalculada {
  const a = indicadoresGeo(geo, periodo.desde, periodo.hasta);
  const p = indicadoresGeo(geo, periodo.anteriorDesde, periodo.anteriorHasta);
  const prev = (k: "menciones" | "comoFuente" | "consultasConMarca" | "cuotaDeVoz") =>
    p.hayDatos ? p[k] : null;

  const porMotor = motoresOrdenados(a.obs.map((o) => o.motor)).map((motor) => {
    const delMotor = a.delCliente.filter((o) => o.motor === motor);
    const conMencion = delMotor.filter((o) => o.mencionada);
    return {
      motor,
      menciones: conMencion.length,
      comoFuente: delMotor.filter((o) => o.citadaComoFuente).length,
      consultas: new Set(conMencion.map((o) => o.consulta)).size,
    };
  });

  const totalMenciones = a.obs.filter((o) => o.mencionada).length;
  const marcas = [geo.marcaCliente, ...geo.competidores.filter((c) => c !== geo.marcaCliente)];
  const competidores = marcas
    .map((marca) => {
      const menciones = a.obs.filter((o) => o.marca === marca && o.mencionada).length;
      return {
        marca,
        esCliente: marca === geo.marcaCliente,
        menciones,
        cuota: Math.min(1, dividir(menciones, totalMenciones)),
      };
    })
    .sort(
      (x, y) =>
        y.menciones - x.menciones ||
        Number(y.esCliente) - Number(x.esCliente) ||
        (x.marca < y.marca ? -1 : x.marca > y.marca ? 1 : 0),
    );

  const porConsulta = new Map<string, GeoObservacion[]>();
  for (const o of a.conMencion) {
    const lista = porConsulta.get(o.consulta);
    if (lista) lista.push(o);
    else porConsulta.set(o.consulta, [o]);
  }
  const consultas = [...porConsulta]
    .map(([consulta, os]) => {
      const posiciones = os.flatMap((o) => (o.posicion === undefined ? [] : [o.posicion]));
      return {
        consulta,
        motores: motoresOrdenados(os.map((o) => o.motor)),
        menciones: os.length,
        comoFuente: os.filter((o) => o.citadaComoFuente).length,
        posicionMedia: posiciones.length > 0 ? suma(posiciones) / posiciones.length : null,
      };
    })
    .sort(
      porDescYTexto(
        (c) => c.menciones,
        (c) => c.consulta,
      ),
    )
    .slice(0, 30);

  const porUrl = new Map<string, { veces: number; motores: GeoMotor[] }>();
  for (const o of a.delCliente) {
    // Una URL cuenta una vez por observación aunque se repita en la lista.
    for (const url of new Set(o.urlsCitadas)) {
      const entrada = porUrl.get(url) ?? { veces: 0, motores: [] };
      entrada.veces += 1;
      entrada.motores.push(o.motor);
      porUrl.set(url, entrada);
    }
  }
  const urlsCitadas = [...porUrl]
    .map(([url, e]) => ({ url, veces: e.veces, motores: motoresOrdenados(e.motores) }))
    .sort(
      porDescYTexto(
        (u) => u.veces,
        (u) => u.url,
      ),
    )
    .slice(0, 20);

  const delClienteTodas = geo.observaciones.filter((o) => o.marca === geo.marcaCliente);

  return {
    marca: geo.marcaCliente,
    motores: motoresOrdenados(a.obs.map((o) => o.motor)),
    kpis: kpisSiHayDatos(a.hayDatos, {
      menciones: crearKpi("Menciones", a.menciones, prev("menciones"), "entero"),
      comoFuente: crearKpi("Citada como fuente", a.comoFuente, prev("comoFuente"), "entero"),
      consultasConMarca: crearKpi(
        "Consultas con la marca",
        a.consultasConMarca,
        prev("consultasConMarca"),
        "entero",
      ),
      cuotaDeVoz: crearKpi("Cuota de voz", a.cuotaDeVoz, prev("cuotaDeVoz"), "porcentaje"),
    }),
    porMotor,
    competidores,
    consultas,
    urlsCitadas,
    evolucion: [
      evolucionVisibilidad(geo, meses),
      serieMensual(
        "menciones",
        "Menciones",
        "entero",
        meses,
        delClienteTodas,
        (m) => m.filter((o) => o.mencionada).length,
      ),
    ],
  };
}
