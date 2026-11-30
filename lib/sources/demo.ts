import {
  type FuenteGa4,
  Ga4Consulta,
  type Ga4FilaDiaria,
  type Ga4Pagina,
  type Ga4Propiedad,
  Ga4Snapshot,
  type GeoObservacion,
  GeoSnapshot,
  type GscFila,
  GscSnapshot,
  type GscTotalDiario,
  TrendsSnapshot,
} from "@/lib/contracts";
import {
  CANALES,
  COMPETIDORES_GEO,
  CONSULTAS_GEO,
  DISPOSITIVOS_GSC,
  DOMINIO,
  GEO_TRENDS,
  INDICE_ORGANICO,
  MARCA,
  MOTORES_GEO,
  PAGINAS,
  PAISES_GSC,
  PALABRAS_CLAVE,
  PROPIEDAD_GA4,
  REGIONES_TRENDS,
  SITIO,
  TERMINOS_TRENDS,
  type PalabraClaveDemo,
} from "./demo-datos/beco";

/**
 * Fuente demo: datos de ejemplo con EXACTAMENTE la forma de los contratos (no hay flags
 * globales de demo: un cliente demo es un cliente con la fuente `demo`).
 *
 * Determinista: cada valor sale de un PRNG con semilla derivada de (escenario, fecha,
 * dimensión), nunca del rango pedido ni de Math.random. Un día concreto da lo mismo pida
 * el rango que pida. Lo único no determinista es `obtenidoEn`, que se puede inyectar.
 */

// --- PRNG ---

/** Hash de 32 bits (FNV-1a con mezcla final tipo murmur) de un texto. */
function hash(texto: string): number {
  let h = 2166136261;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  h = Math.imul(h, 3266489909);
  h ^= h >>> 16;
  return h >>> 0;
}

function mulberry32(semilla: number): () => number {
  let a = semilla;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Aleatorio = () => number;
const aleatorio = (...partes: (string | number)[]): Aleatorio => mulberry32(hash(partes.join("|")));

/** Factor multiplicativo alrededor de 1 con campana (suma de 3 uniformes): 1 ± amplitud. */
const ruido = (r: Aleatorio, amplitud: number): number =>
  1 + amplitud * ((r() + r() + r()) / 1.5 - 1);

const acotar = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const redondear = (v: number, decimales: number) => {
  const k = 10 ** decimales;
  return Math.round(v * k) / k;
};

// --- Fechas (días enteros desde 1970-01-01 UTC) ---

const MS_DIA = 86_400_000;
const MAX_DIAS = 800;

const aDia = (fecha: string): number => Math.floor(Date.parse(`${fecha}T00:00:00Z`) / MS_DIA);
const aFecha = (dia: number): string => new Date(dia * MS_DIA).toISOString().slice(0, 10);
/** 0 = domingo … 6 = sábado (1970-01-01 fue jueves). */
const diaSemana = (dia: number): number => (((dia + 4) % 7) + 7) % 7;
const mesDia = (dia: number): string => aFecha(dia).slice(5);
const diaDelAnio = (dia: number): number => dia - aDia(`${aFecha(dia).slice(0, 4)}-01-01`) + 1;

const ANCLA = aDia("2026-01-01");
/** Años desde el 1 de enero de 2026 (negativo antes). */
const anios = (dia: number) => (dia - ANCLA) / 365;

function rangoDias(desde: string, hasta: string): number[] {
  const a = aDia(desde);
  const b = aDia(hasta);
  if (!Number.isFinite(a) || !Number.isFinite(b)) {
    throw new Error("Rango de fechas inválido para la fuente demo.");
  }
  if (a > b)
    throw new Error("Rango de fechas inválido para la fuente demo: desde es posterior a hasta.");
  if (b - a + 1 > MAX_DIAS) {
    throw new Error(`La fuente demo no admite rangos de más de ${MAX_DIAS} días.`);
  }
  return Array.from({ length: b - a + 1 }, (_, i) => a + i);
}

/**
 * Intensidad (0-1) de la promoción del día. Se repite cada año por mes-día:
 * Black Friday, Cyber Monday y rebajas de enero y de verano.
 */
function intensidadPromo(dia: number): number {
  const md = mesDia(dia);
  if (md >= "11-22" && md <= "11-30") return 1;
  if (md >= "12-01" && md <= "12-02") return 0.6;
  if (md >= "01-07" && md <= "01-20") return 0.5;
  if (md >= "07-01" && md <= "07-10") return 0.4;
  // Campaña puntual de primavera.
  if (dia >= aDia("2026-03-09") && dia <= aDia("2026-03-16")) return 0.7;
  return 0;
}

// --- Opciones y tipo de la fuente ---

export type OpcionesFuenteDemo = {
  /** Reloj para `obtenidoEn`. Por defecto, la hora actual. */
  ahora?: () => Date;
};

export type RangoDemo = { desde: string; hasta: string };

export interface FuenteDemo extends FuenteGa4 {
  readonly escenario: string;
  /** Igual que `obtenerDiario`; el nombre explícito evita confusiones con otras fuentes. */
  obtenerGa4Diario: FuenteGa4["obtenerDiario"];
  obtenerGsc(rango: RangoDemo): Promise<GscSnapshot>;
  obtenerTrends(rango: RangoDemo): Promise<TrendsSnapshot>;
  obtenerGeo(rango: RangoDemo): Promise<GeoSnapshot>;
}

export const ESCENARIOS_DEMO = ["beco"] as const;

// --- GA4 ---

const SESIONES_BASE = 2000;
const VISTAS_POR_SESION = 2.7;
const FACTOR_SEMANAL_WEB = [0.72, 1.05, 1.1, 1.1, 1.05, 0.95, 0.78];

/** Tráfico total del día (todas las fuentes): semana, crecimiento, ola anual y ruido. */
function factorDia(escenario: string, dia: number): number {
  const semana = FACTOR_SEMANAL_WEB[diaSemana(dia)]!;
  const crecimiento = Math.max(0.5, 1 + 0.3 * anios(dia));
  const ola = 1 + 0.05 * Math.sin(2 * Math.PI * anios(dia));
  return semana * crecimiento * ola * ruido(aleatorio(escenario, "dia", dia), 0.07);
}

type FilaCanal = { canal: number; campana: string; reparto: number };

function campanasDelDia(dia: number, indiceCanal: number): FilaCanal[] {
  const c = CANALES[indiceCanal]!;
  // En Black Friday los canales de pago y el email cambian a su campaña promocional.
  if (c.campanaPromo && intensidadPromo(dia) >= 1) {
    return [{ canal: indiceCanal, campana: c.campanaPromo, reparto: 1 }];
  }
  return c.campanas.map(([campana, reparto]) => ({ canal: indiceCanal, campana, reparto }));
}

function sesionesFila(escenario: string, dia: number, f: FilaCanal, fecha: string): number {
  const c = CANALES[f.canal]!;
  const boost = 1 + (c.sensibilidadPromo - 1) * intensidadPromo(dia);
  const r = aleatorio(escenario, "ga4", fecha, c.canal, f.campana);
  return Math.round(
    SESIONES_BASE * factorDia(escenario, dia) * c.cuota * f.reparto * boost * ruido(r, 0.1),
  );
}

/** Sesiones orgánicas del día: base común de GA4 y de la calibración de GSC. */
function sesionesOrganicas(escenario: string, dia: number): number {
  const fecha = aFecha(dia);
  return campanasDelDia(dia, INDICE_ORGANICO).reduce(
    (suma, f) => suma + sesionesFila(escenario, dia, f, fecha),
    0,
  );
}

function filasGa4Dia(escenario: string, dia: number): Ga4FilaDiaria[] {
  const fecha = aFecha(dia);
  const filas: Ga4FilaDiaria[] = [];
  CANALES.forEach((c, indice) => {
    for (const f of campanasDelDia(dia, indice)) {
      const sesiones = sesionesFila(escenario, dia, f, fecha);
      if (sesiones < 1) continue;
      const r = aleatorio(escenario, "ga4-metricas", fecha, c.canal, f.campana);
      const usuariosActivos = Math.round(sesiones * (0.76 + 0.08 * r()));
      const conInteraccion = Math.min(
        sesiones,
        Math.round(sesiones * c.interaccion * ruido(r, 0.05)),
      );
      const transacciones = Math.round(sesiones * c.conversion * ruido(r, 0.25));
      // Generador propio: no altera la secuencia de las demás métricas.
      const re = aleatorio(escenario, "ga4-embudo", fecha, c.canal, f.campana);
      // Embudo coherente: vistas > carrito > checkout > compras; favoritos, fracción de las vistas.
      const iniciosCheckout = Math.max(
        transacciones,
        Math.round(transacciones * (1.8 + 0.8 * re())),
      );
      const agregadosCarrito = Math.max(
        iniciosCheckout,
        Math.round(iniciosCheckout * (1.6 + 0.8 * re())),
      );
      const vistasProducto = Math.max(
        agregadosCarrito + 1,
        Math.round(agregadosCarrito * (3 + 2 * re())),
      );
      const agregadosFavoritos = Math.round(vistasProducto * (0.03 + 0.05 * re()));
      filas.push({
        fecha,
        canal: c.canal,
        campana: f.campana,
        sesiones,
        usuariosActivos,
        usuariosNuevos: Math.round(usuariosActivos * (0.52 + 0.12 * r())),
        sesionesConInteraccion: conInteraccion,
        eventosClave: Math.round(sesiones * 0.035 * ruido(r, 0.3)),
        transacciones,
        ingresos: redondear(transacciones * c.ticket * ruido(r, 0.15), 2),
        vistasProducto,
        agregadosCarrito,
        agregadosFavoritos,
        iniciosCheckout,
        tiempoInteraccionSeg: redondear(conInteraccion * c.segundos * ruido(r, 0.12), 1),
      });
    }
  });
  return filas;
}

function paginasGa4(escenario: string, totalSesiones: number): Ga4Pagina[] {
  const totalPeso = PAGINAS.reduce((s, p) => s + p.peso, 0);
  const totalVistas = totalSesiones * VISTAS_POR_SESION;
  return PAGINAS.map((p) => {
    // El ruido depende solo de la página: el orden relativo no baila entre rangos.
    const r = aleatorio(escenario, "pagina", p.ruta);
    const vistas = Math.round((totalVistas * p.peso * ruido(r, 0.15)) / totalPeso);
    return {
      ruta: p.ruta,
      titulo: p.titulo,
      vistas,
      usuariosActivos: Math.round(vistas * (0.58 + 0.1 * r())),
      tiempoInteraccionSeg: redondear(vistas * p.segundosPorVista * ruido(r, 0.1), 1),
    };
  })
    .sort((a, b) => b.vistas - a.vistas)
    .slice(0, 100);
}

// --- Search Console ---

const FACTOR_SEMANAL_BUSQUEDA = [0.82, 1.05, 1.08, 1.08, 1.03, 0.95, 0.84];
/** CTR esperado según la posición (curva suave; la marca en 1ª posición ronda el 15 %). */
const ctrPorPosicion = (posicion: number) => 0.17 * Math.exp(-0.3 * (posicion - 1));
const FACTOR_CTR_DISPOSITIVO = { MOBILE: 0.95, DESKTOP: 1.1, TABLET: 1 } as const;

/** Combinaciones país × dispositivo con su peso conjunto. */
const COMBINACIONES = PAISES_GSC.flatMap(([pais, wp]) =>
  DISPOSITIVOS_GSC.map(([dispositivo, wd]) => ({ pais, dispositivo, peso: wp * wd })),
);

/** Elige `n` combinaciones distintas con probabilidad proporcional al peso. */
function elegirCombinaciones(r: Aleatorio, n: number) {
  const disponibles = [...COMBINACIONES];
  const elegidas: typeof COMBINACIONES = [];
  for (let i = 0; i < n && disponibles.length > 0; i++) {
    const total = disponibles.reduce((s, c) => s + c.peso, 0);
    let x = r() * total;
    let idx = 0;
    while (idx < disponibles.length - 1 && x >= disponibles[idx]!.peso) {
      x -= disponibles[idx]!.peso;
      idx++;
    }
    elegidas.push(disponibles.splice(idx, 1)[0]!);
  }
  return elegidas;
}

function posicionBase(kw: PalabraClaveDemo, dia: number): number {
  // Mejora lenta a lo largo del año (más SEO acumulado) …
  let posicion = kw.posicion * (1 - 0.06 * acotar(anios(dia), -1, 1));
  // … y saltos puntuales (optimización de una página o pérdida frente a un competidor).
  for (const cambio of kw.cambios ?? []) {
    const avance = acotar((dia - aDia(cambio.desde)) / 10, 0, 1);
    posicion += (cambio.posicion - kw.posicion) * avance;
  }
  return Math.max(1, posicion);
}

type Candidata = {
  consulta: string;
  pagina: string;
  pais: string;
  dispositivo: GscFila["dispositivo"];
  impresiones: number;
  posicion: number;
  ctr: number;
};

function gscDia(escenario: string, dia: number): { filas: GscFila[]; total: GscTotalDiario } {
  const fecha = aFecha(dia);
  const promo = intensidadPromo(dia);
  const candidatas: Candidata[] = [];

  for (const kw of PALABRAS_CLAVE) {
    const r = aleatorio(escenario, "gsc", fecha, kw.consulta);
    // Las consultas de poco volumen no aparecen todos los días.
    if (kw.volumen < 300 && r() < 0.25) continue;
    const estacion = 1 + 0.3 * kw.estacion * Math.sin((2 * Math.PI * (diaDelAnio(dia) - 80)) / 365);
    const oferta = kw.consulta.includes("black friday") || kw.consulta.includes("descuento");
    const volumenDia =
      kw.volumen *
      FACTOR_SEMANAL_BUSQUEDA[diaSemana(dia)]! *
      estacion *
      (1 + (oferta ? 3 * promo : 0.2 * promo)) *
      ruido(r, 0.2);
    const posicion = posicionBase(kw, dia);
    const combos = elegirCombinaciones(r, kw.volumen >= 1000 ? 3 : 2);
    const pesoTotal = combos.reduce((s, c) => s + c.peso, 0);
    for (const c of combos) {
      const ruta = r() < 0.8 ? kw.rutas[0] : (kw.rutas[1] ?? kw.rutas[0]);
      const posFila = Math.max(1, posicion * ruido(r, 0.05));
      candidatas.push({
        consulta: kw.consulta,
        pagina: `${DOMINIO}${ruta}`,
        pais: c.pais,
        dispositivo: c.dispositivo,
        impresiones: (volumenDia * c.peso) / pesoTotal,
        posicion: posFila,
        ctr: ctrPorPosicion(posFila) * FACTOR_CTR_DISPOSITIVO[c.dispositivo] * ruido(r, 0.12),
      });
    }
  }

  // Calibración con GA4: los clics (con el 9 % de búsquedas anonimizadas) rondan las
  // sesiones orgánicas del día.
  const objetivo =
    sesionesOrganicas(escenario, dia) * (0.9 + 0.25 * aleatorio(escenario, "gsc-obj", fecha)());
  const crudos = candidatas.reduce((s, c) => s + c.impresiones * c.ctr, 0);
  const escala = objetivo / (1.09 * Math.max(crudos, 1e-9));

  const filas: GscFila[] = [];
  for (const c of candidatas) {
    const impresiones = Math.round(c.impresiones * escala);
    if (impresiones < 1) continue;
    filas.push({
      fecha,
      consulta: c.consulta,
      pagina: c.pagina,
      pais: c.pais,
      dispositivo: c.dispositivo,
      clics: Math.min(impresiones, Math.round(c.impresiones * escala * c.ctr)),
      impresiones,
      posicion: redondear(c.posicion, 2),
    });
  }

  const impresiones = filas.reduce((s, f) => s + f.impresiones, 0);
  const clics = filas.reduce((s, f) => s + f.clics, 0);
  const posicion = impresiones
    ? filas.reduce((s, f) => s + f.posicion * f.impresiones, 0) / impresiones
    : 1;
  return {
    filas,
    total: {
      fecha,
      clics: Math.round(clics * 1.09),
      impresiones: Math.round(impresiones * 1.12),
      posicion: redondear(Math.max(1, posicion), 2),
    },
  };
}

// --- Google Trends ---

function puntoTrends(escenario: string, dia: number) {
  const valores: Record<string, number> = {};
  for (const t of TERMINOS_TRENDS) {
    const r = aleatorio(escenario, "trends", aFecha(dia), t.termino);
    // Hemisferio sur: el verano (pico +1) cae en diciembre-febrero.
    const estacion = 1 + 0.35 * t.estacion * Math.cos((2 * Math.PI * (diaDelAnio(dia) - 15)) / 365);
    const crecimiento = 1 + 0.1 * acotar(anios(dia), -1, 1);
    const promo = t.termino === "zapatillas" ? 1 + 0.35 * intensidadPromo(dia) : 1;
    valores[t.termino] = acotar(
      Math.round(t.base * estacion * crecimiento * promo * ruido(r, 0.12)),
      0,
      100,
    );
  }
  return { fecha: aFecha(dia), valores };
}

// --- GEO ---

const URLS_COMPETIDOR = ["/", "/catalogo", "/blog/guia-de-compra", "/ofertas"];

function observacionesGeoDia(escenario: string, dia: number): GeoObservacion[] {
  const fecha = aFecha(dia);
  const tendencia = acotar(1 + 0.35 * anios(dia), 0.6, 1.5);
  const observaciones: GeoObservacion[] = [];

  for (const motor of MOTORES_GEO) {
    for (const consulta of CONSULTAS_GEO) {
      const r = aleatorio(escenario, "geo", fecha, motor.motor, consulta);
      const nombraMarca = consulta.includes(MARCA);
      const mencionados: { marca: string; dominio: string; orden: number }[] = [];

      const pBeco = acotar(motor.mencion * tendencia * (nombraMarca ? 3 : 1), 0, 0.95);
      const becoMencionada = r() < pBeco;
      if (becoMencionada) mencionados.push({ marca: MARCA, dominio: DOMINIO, orden: r() });
      for (const comp of COMPETIDORES_GEO) {
        const pComp = comp.probabilidad * (consulta.includes(comp.marca) ? 2 : 1);
        if (r() < acotar(pComp, 0, 0.95)) {
          mencionados.push({ marca: comp.marca, dominio: comp.dominio, orden: r() });
        }
      }
      // El orden de aparición en la respuesta es aleatorio (pero fijo para esa observación).
      mencionados.sort((a, b) => a.orden - b.orden);

      const registrar = (marca: string, dominio: string, posicionEnLista: number | undefined) => {
        const mencionada = posicionEnLista !== undefined;
        const citada = mencionada && r() < motor.citacion;
        const urls: string[] = [];
        if (citada) {
          const n = r() < 0.7 ? 1 : 2;
          for (let i = 0; i < n; i++) {
            const ruta =
              marca === MARCA
                ? PAGINAS[Math.floor(r() * 20)]!.ruta
                : URLS_COMPETIDOR[Math.floor(r() * URLS_COMPETIDOR.length)]!;
            const url = `${dominio}${ruta}`;
            if (!urls.includes(url)) urls.push(url);
          }
        }
        observaciones.push({
          fecha,
          motor: motor.motor,
          consulta,
          marca,
          mencionada,
          citadaComoFuente: citada,
          ...(mencionada ? { posicion: posicionEnLista } : {}),
          urlsCitadas: urls,
        });
      };

      // La marca del cliente se registra siempre (también cuando no aparece); los
      // competidores solo cuando la respuesta los menciona.
      mencionados.forEach((m, i) => {
        if (m.marca !== MARCA) registrar(m.marca, m.dominio, i + 1);
      });
      const indiceBeco = mencionados.findIndex((m) => m.marca === MARCA);
      registrar(MARCA, DOMINIO, indiceBeco >= 0 ? indiceBeco + 1 : undefined);
    }
  }
  return observaciones;
}

// --- Fuente ---

export function crearFuenteDemo(escenario: string, opciones: OpcionesFuenteDemo = {}): FuenteDemo {
  if (!(ESCENARIOS_DEMO as readonly string[]).includes(escenario)) {
    throw new Error(
      `Escenario demo desconocido: "${escenario}". Escenarios disponibles: ${ESCENARIOS_DEMO.join(", ")}.`,
    );
  }
  const ahora = opciones.ahora ?? (() => new Date());
  const obtenidoEn = () => ahora().toISOString();

  const obtenerGa4Diario: FuenteGa4["obtenerDiario"] = async (consultaEntrada) => {
    const consulta = Ga4Consulta.parse(consultaEntrada);
    const dias = rangoDias(consulta.desde, consulta.hasta);
    const filas = dias.flatMap((d) => filasGa4Dia(escenario, d));
    const sesiones = filas.reduce((s, f) => s + f.sesiones, 0);
    // Usuarios únicos del rango: no son la suma de los diarios (un usuario vuelve varios días).
    const usuariosDia = filas.reduce((s, f) => s + f.usuariosActivos, 0) * 0.92;
    const usuariosActivosTotales = Math.round(usuariosDia / (1 + 0.22 * Math.log(dias.length)));
    return Ga4Snapshot.parse({
      propiedadId: consulta.propiedadId,
      moneda: "EUR",
      zonaHoraria: "Europe/Madrid",
      desde: consulta.desde,
      hasta: consulta.hasta,
      filas,
      paginas: paginasGa4(escenario, sesiones),
      usuariosActivosTotales,
      obtenidoEn: obtenidoEn(),
    });
  };

  return {
    escenario,
    obtenerGa4Diario,
    obtenerDiario: obtenerGa4Diario,

    async listarPropiedades(): Promise<Ga4Propiedad[]> {
      return [{ id: PROPIEDAD_GA4, nombre: "BECO (demo)", cuenta: "Cuenta demo" }];
    },

    async obtenerGsc({ desde, hasta }) {
      const dias = rangoDias(desde, hasta).map((d) => gscDia(escenario, d));
      return GscSnapshot.parse({
        sitio: SITIO,
        desde,
        hasta,
        totalesDiarios: dias.map((d) => d.total),
        filas: dias.flatMap((d) => d.filas),
        obtenidoEn: obtenidoEn(),
      });
    },

    async obtenerTrends({ desde, hasta }) {
      const semanas = rangoDias(desde, hasta).filter((d) => diaSemana(d) === 0);
      return TrendsSnapshot.parse({
        terminos: TERMINOS_TRENDS.map((t) => t.termino),
        geo: GEO_TRENDS,
        desde,
        hasta,
        interes: semanas.map((d) => puntoTrends(escenario, d)),
        relacionadas: TERMINOS_TRENDS.flatMap((t) => [
          ...t.relacionadas.map((q) => ({
            termino: t.termino,
            consulta: q.consulta,
            tipo: "top" as const,
            valor: q.valor,
            explosiva: false,
          })),
          ...t.enAlza.map((q) => ({
            termino: t.termino,
            consulta: q.consulta,
            tipo: "en-alza" as const,
            valor: q.valor,
            explosiva: q.explosiva ?? false,
          })),
        ]),
        regiones: TERMINOS_TRENDS.flatMap((t) => {
          const brutas = REGIONES_TRENDS.map(
            (reg) => reg.peso * ruido(aleatorio(escenario, "region", t.termino, reg.codigo), 0.12),
          );
          const maximo = Math.max(...brutas);
          return REGIONES_TRENDS.map((reg, i) => ({
            termino: t.termino,
            region: reg.region,
            codigo: reg.codigo,
            interes: Math.round((100 * brutas[i]!) / maximo),
          }));
        }),
        obtenidoEn: obtenidoEn(),
      });
    },

    async obtenerGeo({ desde, hasta }) {
      // Una medición semanal (lunes) de cada consulta en cada motor.
      const lunes = rangoDias(desde, hasta).filter((d) => diaSemana(d) === 1);
      return GeoSnapshot.parse({
        marcaCliente: MARCA,
        competidores: COMPETIDORES_GEO.map((c) => c.marca),
        desde,
        hasta,
        observaciones: lunes.flatMap((d) => observacionesGeoDia(escenario, d)),
        obtenidoEn: obtenidoEn(),
      });
    },
  };
}
