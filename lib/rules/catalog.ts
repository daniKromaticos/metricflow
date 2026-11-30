import { z } from "zod";
import type {
  CategoriaRegla,
  EstadoRegla,
  EvidenciaRegla,
  FuenteMetrica,
  MetricaId,
  Metrics,
  RuleId,
  Severidad,
  ValorMetrica,
} from "@/lib/contracts";
import { fDecimal, fEntero, fMoneda, fPorcentaje, fTruncado, fVariacion } from "./formato-mensajes";

/**
 * Catálogo de reglas determinísticas (sin IA). Cada regla tiene un `id` estable (nunca se
 * renombra: lo guardan client_rule_settings y los reportes), un schema Zod de sus umbrales con
 * valores por defecto y una función `evaluar` pura.
 *
 * Convenciones:
 * - Umbrales de variación/diferencia: INCLUSIVOS (el valor exacto del umbral dispara). Se
 *   comparan con una tolerancia de 1e-9 para absorber el error de coma flotante.
 * - Umbrales de nivel absoluto: se documentan en cada regla (ROAS usa "<" estricto porque
 *   ROAS = 1 es punto de equilibrio, no pérdida; frecuencia y gasto mínimo son inclusivos).
 * - Mínimos de volumen: inclusivos (volumen >= mínimo basta para opinar). Por debajo → sin-datos.
 * - Métrica ausente/null, sin anterior o con volumen insuficiente → sin-datos.
 */

const EPS = 1e-9;
const alcanzaMax = (x: number, umbral: number) => x >= umbral - EPS;
const alcanzaMin = (x: number, umbral: number) => x <= umbral + EPS;

export interface ResultadoEvaluacion {
  estado: Exclude<EstadoRegla, "desactivada">;
  severidad: Severidad | null;
  mensaje: string;
  evidencia: EvidenciaRegla[];
}

export interface Regla {
  id: RuleId;
  fuente: FuenteMetrica;
  categoria: CategoriaRegla;
  titulo: string;
  /** Pregunta de negocio que responde. */
  pregunta: string;
  /** Schema de umbrales: parse({}) devuelve los valores por defecto. */
  umbrales: z.ZodObject;
  evaluar(metrics: Metrics, umbrales: Record<string, number>): ResultadoEvaluacion;
}

function definir<S extends z.ZodObject>(
  def: Omit<Regla, "umbrales" | "evaluar"> & {
    umbrales: S;
    evaluar(metrics: Metrics, umbrales: z.output<S>): ResultadoEvaluacion;
  },
): Regla {
  return {
    ...def,
    evaluar: (m, u) => def.evaluar(m, u as z.output<S>),
  };
}

// ---------- utilidades ----------

/** Tope de los umbrales de volumen y gasto (evita valores absurdos que apagan la regla). */
const MAX_VOLUMEN = 1e9;

const num = (porDefecto: number, min: number, max: number) =>
  z
    .number("Debe ser un número")
    .finite()
    .min(min, `Debe ser ≥ ${min}`)
    .max(max, `Debe ser ≤ ${max}`)
    .default(porDefecto);

function ev(metrica: MetricaId, v: ValorMetrica): EvidenciaRegla {
  return {
    metrica,
    valor: v.valor,
    anterior: v.anterior,
    variacion: v.variacion,
    diferencia: v.diferencia,
  };
}

function evidenciaDe(m: Metrics, ids: readonly MetricaId[]): EvidenciaRegla[] {
  const out: EvidenciaRegla[] = [];
  for (const id of ids) {
    const v = m.metricas[id];
    if (v) out.push(ev(id, v));
  }
  return out;
}

function sinDatos(m: Metrics, ids: readonly MetricaId[]): ResultadoEvaluacion {
  return { estado: "sin-datos", severidad: null, mensaje: "", evidencia: evidenciaDe(m, ids) };
}

function ok(m: Metrics, ids: readonly MetricaId[]): ResultadoEvaluacion {
  return { estado: "ok", severidad: null, mensaje: "", evidencia: evidenciaDe(m, ids) };
}

function disparada(
  m: Metrics,
  ids: readonly MetricaId[],
  severidad: Severidad,
  mensaje: string,
): ResultadoEvaluacion {
  return { estado: "disparada", severidad, mensaje, evidencia: evidenciaDe(m, ids) };
}

function formatear(v: ValorMetrica, n: number, monedas: Metrics["monedas"]): string {
  switch (v.formato) {
    case "porcentaje":
      return fPorcentaje(n, 2);
    case "moneda":
      return fMoneda(n, v.fuente === "metaAds" ? monedas.metaAds : monedas.ga4);
    case "decimal":
    case "posicion":
      return fDecimal(n, 1);
    case "duracion":
    case "entero":
      return fEntero(n);
  }
}

/** Regla "una métrica cae X % o más" con dos niveles y mínimo de volumen en el anterior. */
function reglaCaida(cfg: {
  id: RuleId;
  fuente: FuenteMetrica;
  titulo: string;
  pregunta: string;
  metrica: MetricaId;
  sujeto: string; // "Las sesiones"
  verbo: string; // "bajaron"
  avisoDefecto: number;
  criticoDefecto: number;
  minAnterior: number;
}): Regla {
  const schema = z
    .strictObject({
      caidaAviso: num(cfg.avisoDefecto, 0.01, 1),
      caidaCritico: num(cfg.criticoDefecto, 0.01, 1),
      minAnterior: num(cfg.minAnterior, 0, MAX_VOLUMEN),
    })
    .refine((u) => u.caidaCritico >= u.caidaAviso, {
      message: "caidaCritico debe ser ≥ caidaAviso",
    });
  return definir({
    id: cfg.id,
    fuente: cfg.fuente,
    categoria: "alerta",
    titulo: cfg.titulo,
    pregunta: cfg.pregunta,
    umbrales: schema,
    evaluar(m, u) {
      const ids = [cfg.metrica] as const;
      const v = m.metricas[cfg.metrica];
      if (!v || v.valor === null || v.anterior === null || v.variacion === null) {
        return sinDatos(m, ids);
      }
      if (v.anterior < u.minAnterior) return sinDatos(m, ids);
      const sev: Severidad | null = alcanzaMin(v.variacion, -u.caidaCritico)
        ? "critico"
        : alcanzaMin(v.variacion, -u.caidaAviso)
          ? "aviso"
          : null;
      if (!sev) return ok(m, ids);
      return disparada(
        m,
        ids,
        sev,
        `${cfg.sujeto} ${cfg.verbo} un ${fVariacion(v.variacion)} (de ${formatear(v, v.anterior, m.monedas)} a ${formatear(v, v.valor, m.monedas)})`,
      );
    },
  });
}

// ---------- reglas ----------

/** gsc.caida-clics: variación <= -20 % aviso / <= -40 % crítico; mínimo 100 clics en el anterior. */
const caidaClics = reglaCaida({
  id: "gsc.caida-clics",
  fuente: "gsc",
  titulo: "Caída de clics en Google",
  pregunta: "¿Estamos perdiendo clics desde Google frente al periodo anterior?",
  metrica: "gsc.clics",
  sujeto: "Los clics",
  verbo: "bajaron",
  avisoDefecto: 0.2,
  criticoDefecto: 0.4,
  minAnterior: 100,
});

/** gsc.empeora-posicion: la posición media sube >= 2 puestos (diferencia); mínimo 1.000 impresiones. */
const empeoraPosicion = definir({
  id: "gsc.empeora-posicion",
  fuente: "gsc",
  categoria: "alerta",
  titulo: "Empeora la posición media",
  pregunta: "¿Estamos bajando puestos en los resultados de Google?",
  umbrales: z.strictObject({
    subidaPuestos: num(2, 0.1, 100),
    minImpresiones: num(1000, 0, MAX_VOLUMEN),
  }),
  evaluar(m, u) {
    const ids = ["gsc.posicion", "gsc.impresiones"] as const;
    const p = m.metricas["gsc.posicion"];
    const imp = m.metricas["gsc.impresiones"];
    if (!p || p.valor === null || p.anterior === null || p.diferencia === null) {
      return sinDatos(m, ids);
    }
    if (!imp || imp.valor === null || imp.valor < u.minImpresiones) return sinDatos(m, ids);
    if (!alcanzaMax(p.diferencia, u.subidaPuestos)) return ok(m, ids);
    return disparada(
      m,
      ids,
      "aviso",
      `La posición media empeoró ${fDecimal(p.diferencia, 1)} puestos (de ${fDecimal(p.anterior, 1)} a ${fDecimal(p.valor, 1)})`,
    );
  },
});

/** gsc.caida-ctr: CTR varía <= -20 % con >= 1.000 impresiones en el periodo actual y en el anterior. */
const caidaCtr = definir({
  id: "gsc.caida-ctr",
  fuente: "gsc",
  categoria: "alerta",
  titulo: "Caída del CTR en Google",
  pregunta: "¿Google nos muestra pero cada vez nos clican menos?",
  umbrales: z.strictObject({
    caidaAviso: num(0.2, 0.01, 1),
    minImpresiones: num(1000, 0, MAX_VOLUMEN),
  }),
  evaluar(m, u) {
    const ids = ["gsc.ctr", "gsc.impresiones"] as const;
    const c = m.metricas["gsc.ctr"];
    const imp = m.metricas["gsc.impresiones"];
    if (!c || c.valor === null || c.anterior === null || c.variacion === null) {
      return sinDatos(m, ids);
    }
    if (!imp || imp.valor === null || imp.anterior === null) return sinDatos(m, ids);
    if (imp.valor < u.minImpresiones || imp.anterior < u.minImpresiones) {
      return sinDatos(m, ids);
    }
    if (!alcanzaMin(c.variacion, -u.caidaAviso)) return ok(m, ids);
    return disparada(
      m,
      ids,
      "aviso",
      `El CTR bajó un ${fVariacion(c.variacion)} (de ${fPorcentaje(c.anterior, 2)} a ${fPorcentaje(c.valor, 2)}) con ${fEntero(imp.valor)} impresiones`,
    );
  },
});

/** ga4.caida-sesiones: <= -20 % aviso / <= -40 % crítico; mínimo 200 sesiones en el anterior. */
const caidaSesiones = reglaCaida({
  id: "ga4.caida-sesiones",
  fuente: "ga4",
  titulo: "Caída de sesiones",
  pregunta: "¿Está bajando el tráfico total de la web?",
  metrica: "ga4.sesiones",
  sujeto: "Las sesiones",
  verbo: "bajaron",
  avisoDefecto: 0.2,
  criticoDefecto: 0.4,
  minAnterior: 200,
});

/** ga4.caida-organico: <= -20 % aviso / <= -40 % crítico; mínimo 100 sesiones orgánicas en el anterior. */
const caidaOrganico = reglaCaida({
  id: "ga4.caida-organico",
  fuente: "ga4",
  titulo: "Caída del tráfico orgánico",
  pregunta: "¿Estamos perdiendo visitas que llegan desde buscadores?",
  metrica: "ga4.sesionesOrganicas",
  sujeto: "Las sesiones orgánicas",
  verbo: "bajaron",
  avisoDefecto: 0.2,
  criticoDefecto: 0.4,
  minAnterior: 100,
});

/** ga4.caida-tasa-conversion: tasa varía <= -25 %; mínimo 200 sesiones y 10 conversiones en el anterior. */
const caidaTasaConversion = definir({
  id: "ga4.caida-tasa-conversion",
  fuente: "ga4",
  categoria: "alerta",
  titulo: "Caída de la tasa de conversión",
  pregunta: "¿La web convierte peor a las visitas que recibe?",
  umbrales: z.strictObject({
    caidaAviso: num(0.25, 0.01, 1),
    minSesionesAnterior: num(200, 0, MAX_VOLUMEN),
    minConversionesAnterior: num(10, 0, MAX_VOLUMEN),
  }),
  evaluar(m, u) {
    const ids = ["ga4.tasaConversion", "ga4.sesiones", "ga4.conversiones"] as const;
    const t = m.metricas["ga4.tasaConversion"];
    const s = m.metricas["ga4.sesiones"];
    const c = m.metricas["ga4.conversiones"];
    if (!t || t.valor === null || t.anterior === null || t.variacion === null) {
      return sinDatos(m, ids);
    }
    if (!s || s.anterior === null || s.anterior < u.minSesionesAnterior) return sinDatos(m, ids);
    if (!c || c.anterior === null || c.anterior < u.minConversionesAnterior) {
      return sinDatos(m, ids);
    }
    if (!alcanzaMin(t.variacion, -u.caidaAviso)) return ok(m, ids);
    return disparada(
      m,
      ids,
      "aviso",
      `La tasa de conversión bajó un ${fVariacion(t.variacion)} (de ${fPorcentaje(t.anterior, 2)} a ${fPorcentaje(t.valor, 2)})`,
    );
  },
});

/** ga4.crece-trafico (oportunidad, info): sesiones >= +25 %; mínimo 200 sesiones en el anterior. */
const creceTrafico = definir({
  id: "ga4.crece-trafico",
  fuente: "ga4",
  categoria: "oportunidad",
  titulo: "Crece el tráfico",
  pregunta: "¿Hay un repunte de tráfico que podamos aprovechar?",
  umbrales: z.strictObject({
    subidaMinima: num(0.25, 0.01, 100),
    minAnterior: num(200, 0, MAX_VOLUMEN),
  }),
  evaluar(m, u) {
    const ids = ["ga4.sesiones"] as const;
    const v = m.metricas["ga4.sesiones"];
    if (!v || v.valor === null || v.anterior === null || v.variacion === null) {
      return sinDatos(m, ids);
    }
    if (v.anterior < u.minAnterior) return sinDatos(m, ids);
    if (!alcanzaMax(v.variacion, u.subidaMinima)) return ok(m, ids);
    return disparada(
      m,
      ids,
      "info",
      `Las sesiones subieron un ${fVariacion(v.variacion)} (de ${fEntero(v.anterior)} a ${fEntero(v.valor)})`,
    );
  },
});

/**
 * metaAds.roas-bajo: ROAS < 1 crítico / < 1,5 aviso (estrictos: ROAS = 1 es equilibrio). Solo
 * con gasto >= gastoMinimo y alguna compra o valor; sin compras lo cubre gasto-sin-compras.
 */
const roasBajo = definir({
  id: "metaAds.roas-bajo",
  fuente: "metaAds",
  categoria: "alerta",
  titulo: "ROAS bajo",
  pregunta: "¿Los anuncios devuelven menos de lo que cuestan?",
  umbrales: z
    .strictObject({
      roasCritico: num(1, 0.01, 100),
      roasAviso: num(1.5, 0.01, 100),
      gastoMinimo: num(100, 0, MAX_VOLUMEN),
    })
    .refine((u) => u.roasAviso >= u.roasCritico, {
      message: "roasAviso debe ser ≥ roasCritico",
    }),
  evaluar(m, u) {
    const ids = [
      "metaAds.roas",
      "metaAds.gasto",
      "metaAds.compras",
      "metaAds.valorCompras",
    ] as const;
    const r = m.metricas["metaAds.roas"];
    const g = m.metricas["metaAds.gasto"];
    const c = m.metricas["metaAds.compras"];
    const val = m.metricas["metaAds.valorCompras"];
    if (!r || r.valor === null || !g || g.valor === null || !c || c.valor === null) {
      return sinDatos(m, ids);
    }
    if (g.valor < u.gastoMinimo) return sinDatos(m, ids);
    if (!(c.valor > 0 || (val?.valor ?? 0) > 0)) return sinDatos(m, ids);
    const sev: Severidad | null =
      r.valor < u.roasCritico ? "critico" : r.valor < u.roasAviso ? "aviso" : null;
    if (!sev) return ok(m, ids);
    return disparada(
      m,
      ids,
      sev,
      `El ROAS es ${fTruncado(r.valor, 2)} con un gasto de ${fMoneda(g.valor, m.monedas.metaAds)}`,
    );
  },
});

/**
 * metaAds.gasto-sin-compras (crítico): gasto >= gastoMinimo y 0 compras. DECISIÓN: solo se evalúa
 * si el periodo anterior tuvo compras (> 0); si no las hubo nunca (o no hay anterior) la cuenta
 * puede no tener objetivo de venta (leads, tráfico) y la alerta sería ruido → sin-datos.
 */
const gastoSinCompras = definir({
  id: "metaAds.gasto-sin-compras",
  fuente: "metaAds",
  categoria: "alerta",
  titulo: "Gasto sin compras",
  pregunta: "¿Estamos gastando en anuncios sin conseguir ninguna compra?",
  umbrales: z.strictObject({ gastoMinimo: num(100, 0, MAX_VOLUMEN) }),
  evaluar(m, u) {
    const ids = ["metaAds.gasto", "metaAds.compras"] as const;
    const g = m.metricas["metaAds.gasto"];
    const c = m.metricas["metaAds.compras"];
    if (!g || g.valor === null || !c || c.valor === null) return sinDatos(m, ids);
    if (g.valor < u.gastoMinimo) return sinDatos(m, ids);
    if (c.valor > 0) return ok(m, ids);
    if (c.anterior === null || c.anterior <= 0) return sinDatos(m, ids);
    return disparada(
      m,
      ids,
      "critico",
      `Se gastaron ${fMoneda(g.valor, m.monedas.metaAds)} sin ninguna compra (en el periodo anterior hubo ${fDecimal(c.anterior, 1)})`,
    );
  },
});

/** metaAds.sube-coste-compra: >= +30 % aviso / >= +60 % crítico; mínimo 5 compras en ambos periodos. */
const subeCosteCompra = definir({
  id: "metaAds.sube-coste-compra",
  fuente: "metaAds",
  categoria: "alerta",
  titulo: "Sube el coste por compra",
  pregunta: "¿Cada compra nos está costando más que antes?",
  umbrales: z
    .strictObject({
      subidaAviso: num(0.3, 0.01, 100),
      subidaCritico: num(0.6, 0.01, 100),
      minCompras: num(5, 0, MAX_VOLUMEN),
    })
    .refine((u) => u.subidaCritico >= u.subidaAviso, {
      message: "subidaCritico debe ser ≥ subidaAviso",
    }),
  evaluar(m, u) {
    const ids = ["metaAds.costePorCompra", "metaAds.compras"] as const;
    const cc = m.metricas["metaAds.costePorCompra"];
    const c = m.metricas["metaAds.compras"];
    if (!cc || cc.valor === null || cc.anterior === null || cc.variacion === null) {
      return sinDatos(m, ids);
    }
    if (!c || c.valor === null || c.anterior === null) return sinDatos(m, ids);
    if (c.valor < u.minCompras || c.anterior < u.minCompras) return sinDatos(m, ids);
    const sev: Severidad | null = alcanzaMax(cc.variacion, u.subidaCritico)
      ? "critico"
      : alcanzaMax(cc.variacion, u.subidaAviso)
        ? "aviso"
        : null;
    if (!sev) return ok(m, ids);
    return disparada(
      m,
      ids,
      sev,
      `El coste por compra subió un ${fVariacion(cc.variacion)} (de ${fMoneda(cc.anterior, m.monedas.metaAds)} a ${fMoneda(cc.valor, m.monedas.metaAds)})`,
    );
  },
});

/**
 * metaAds.frecuencia-alta: frecuencia >= 3 aviso / >= 5 crítico (fatiga de anuncios). Mínimo
 * 5.000 impresiones: con poco volumen el alcance (a veces estimado) hace la frecuencia ruidosa.
 */
const frecuenciaAlta = definir({
  id: "metaAds.frecuencia-alta",
  fuente: "metaAds",
  categoria: "alerta",
  titulo: "Frecuencia alta",
  pregunta: "¿Estamos saturando a la misma audiencia con los anuncios?",
  umbrales: z
    .strictObject({
      frecuenciaAviso: num(3, 1, 50),
      frecuenciaCritico: num(5, 1, 50),
      minImpresiones: num(5000, 0, MAX_VOLUMEN),
    })
    .refine((u) => u.frecuenciaCritico >= u.frecuenciaAviso, {
      message: "frecuenciaCritico debe ser ≥ frecuenciaAviso",
    }),
  evaluar(m, u) {
    const ids = ["metaAds.frecuencia", "metaAds.impresiones", "metaAds.alcance"] as const;
    const f = m.metricas["metaAds.frecuencia"];
    const imp = m.metricas["metaAds.impresiones"];
    if (!f || f.valor === null) return sinDatos(m, ids);
    if (!imp || imp.valor === null || imp.valor < u.minImpresiones) return sinDatos(m, ids);
    const sev: Severidad | null = alcanzaMax(f.valor, u.frecuenciaCritico)
      ? "critico"
      : alcanzaMax(f.valor, u.frecuenciaAviso)
        ? "aviso"
        : null;
    if (!sev) return ok(m, ids);
    return disparada(
      m,
      ids,
      sev,
      `Cada persona vio los anuncios ${fTruncado(f.valor, 2)} veces de media (${fEntero(imp.valor)} impresiones)`,
    );
  },
});

/** geo.caida-visibilidad: la visibilidad en IA baja >= 5 puntos porcentuales (diferencia <= -0,05). */
const caidaVisibilidad = definir({
  id: "geo.caida-visibilidad",
  fuente: "geo",
  categoria: "alerta",
  titulo: "Caída de visibilidad en IA",
  pregunta: "¿Los motores de IA mencionan menos a la marca que antes?",
  umbrales: z.strictObject({ caidaPuntos: num(0.05, 0.01, 1) }),
  evaluar(m, u) {
    const ids = ["geo.visibilidad"] as const;
    const v = m.metricas["geo.visibilidad"];
    if (!v || v.valor === null || v.anterior === null || v.diferencia === null) {
      return sinDatos(m, ids);
    }
    if (!alcanzaMin(v.diferencia, -u.caidaPuntos)) return ok(m, ids);
    return disparada(
      m,
      ids,
      "aviso",
      `La visibilidad en IA bajó ${fDecimal(Math.abs(v.diferencia) * 100, 1)} puntos porcentuales (de ${fPorcentaje(v.anterior, 1)} a ${fPorcentaje(v.valor, 1)})`,
    );
  },
});

/** Catálogo en ORDEN FIJO: el orden de evaluate() es este. */
export const CATALOGO: readonly Regla[] = [
  caidaClics,
  empeoraPosicion,
  caidaCtr,
  caidaSesiones,
  caidaOrganico,
  caidaTasaConversion,
  creceTrafico,
  roasBajo,
  gastoSinCompras,
  subeCosteCompra,
  frecuenciaAlta,
  caidaVisibilidad,
];

export function buscarRegla(ruleId: string): Regla | undefined {
  return CATALOGO.find((r) => r.id === ruleId);
}

/** Umbrales por defecto de una regla. */
export function umbralesPorDefecto(regla: Regla): Record<string, number> {
  return regla.umbrales.parse({}) as Record<string, number>;
}

/**
 * Umbrales efectivos = por defecto + sobrescrituras. Las claves desconocidas se ignoran. Primero
 * se intenta el conjunto completo de sobrescrituras; solo si no es válido se aceptan una a una
 * (claves en orden alfabético) las que lo sean, y las demás quedan con su valor por defecto.
 */
export function resolverUmbrales(
  regla: Regla,
  sobrescrituras: Record<string, number>,
): Record<string, number> {
  const claves = Object.keys(regla.umbrales.shape).sort();
  const conocidas: Record<string, number> = {};
  for (const clave of claves) {
    const valor = sobrescrituras[clave];
    if (valor !== undefined) conocidas[clave] = valor;
  }
  // 1) El conjunto completo: pares que solo son válidos juntos (p. ej. caidaAviso 0,5 con
  //    caidaCritico 0,6) se conservan.
  const completo = regla.umbrales.safeParse(conocidas);
  if (completo.success) return completo.data as Record<string, number>;
  // 2) Si falla, se descartan las inválidas una a una (orden alfabético, determinístico).
  let efectivos = umbralesPorDefecto(regla);
  for (const clave of Object.keys(conocidas)) {
    const prueba = regla.umbrales.safeParse({ ...efectivos, [clave]: conocidas[clave] });
    if (prueba.success) efectivos = prueba.data as Record<string, number>;
  }
  return efectivos;
}

export type ValidacionUmbrales =
  { ok: true; umbrales: Record<string, number> } | { ok: false; error: string };

/**
 * Valida umbrales antes de guardarlos (la UI de T-31). Estricta: rechaza claves desconocidas.
 * Devuelve el conjunto completo (defaults + los indicados).
 */
export function validarUmbrales(
  ruleId: string,
  umbrales: Record<string, number>,
): ValidacionUmbrales {
  const regla = buscarRegla(ruleId);
  if (!regla) return { ok: false, error: `La regla «${ruleId}» no existe` };
  const r = regla.umbrales.safeParse(umbrales);
  if (r.success) return { ok: true, umbrales: r.data as Record<string, number> };
  const mensajes = r.error.issues.map((i) => {
    const ruta = i.path.join(".");
    if (i.code === "unrecognized_keys") return `Umbral desconocido: ${i.keys.join(", ")}`;
    if (i.code === "custom") return i.message;
    return `El umbral «${ruta || "umbrales"}» no es válido (${i.message})`;
  });
  return { ok: false, error: mensajes.join("; ") };
}
