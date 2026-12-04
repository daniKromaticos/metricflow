import "server-only";

import { createHmac } from "node:crypto";
import { ZodError } from "zod";
import {
  type CredencialMetaCliente,
  type FuenteMetaAds,
  type OrigenCredencialMeta,
  MetaAdsConsulta,
  type MetaAdsFilaDiaria,
  MetaAdsSnapshot,
  type MetaAlcanceCampana,
  type MetaAnuncio,
  type MetaAnuncioDiario,
  UrlPublicacionMeta,
  type MetaAnuncioPeriodo,
  type MetaCampana,
  type MetaEstadoCampana,
  type MetaPresupuesto,
  MetaCuentaId,
  MetaCuentaPublicitaria,
} from "@/lib/contracts";
import { env } from "@/lib/env";
import { ErrorMetaAds, traducirErrorMeta } from "./meta-ads-errores";
import { rangosUnicos } from "./tipos-periodo";

/** Ids por petición a /ads con filtering IN (máximo de Meta). */
const IDS_POR_LOTE_ANUNCIOS = 50;
/** Todos los effective_status de un anuncio (incluye archivados y eliminados). */
const ESTADOS_EFECTIVOS_ANUNCIO = [
  "ACTIVE",
  "PAUSED",
  "ADSET_PAUSED",
  "CAMPAIGN_PAUSED",
  "ARCHIVED",
  "DELETED",
  "IN_PROCESS",
  "WITH_ISSUES",
  "DISAPPROVED",
  "PENDING_REVIEW",
  "PREAPPROVED",
  "PENDING_BILLING_INFO",
];
/** Miniatura de 128 px (nítida a 48 px en retina) y la grande de 600 px, en peticiones separadas. */
const CAMPOS_ANUNCIO =
  "id,name,effective_status,campaign_id,preview_shareable_link,creative.thumbnail_width(128).thumbnail_height(128){thumbnail_url,effective_object_story_id,instagram_permalink_url}";
const CAMPOS_MINIATURA_GRANDE =
  "id,creative.thumbnail_width(600).thumbnail_height(600){thumbnail_url}";
/** Largo máximo de la miniatura (el contrato la limita a 2048). */
const MAX_LARGO_MINIATURA = 2048;

/** Peticiones de alcance (cuenta + campañas) simultáneas como máximo, con un único limitador por obtenerDiario. */
const CONCURRENCIA_ALCANCE = 4;

/** Limitador: como mucho `n` tareas en vuelo a la vez; las demás esperan su turno (FIFO). */
function crearLimitador(n: number) {
  let activas = 0;
  const cola: (() => void)[] = [];
  return async function limitar<T>(tarea: () => Promise<T>): Promise<T> {
    if (activas >= n) await new Promise<void>((seguir) => cola.push(seguir));
    activas++;
    try {
      return await tarea();
    } finally {
      activas--;
      cola.shift()?.();
    }
  };
}

/** Versión de la Graph API (estable; changelog de Meta: v27.0 salió el 2026-11-04, v26.0 el 2026-07-29). */
export const VERSION_GRAPH_API = "v26.0";
const ORIGEN = "https://graph.facebook.com";
const BASE = `${ORIGEN}/${VERSION_GRAPH_API}`;
const TIEMPO_MAX_MS = 30_000;
/** Tope de seguridad contra bucles de paginación. */
const MAX_PAGINAS = 50;
/** El insights diario se pide en tramos de este tamaño para no exceder el límite de datos de Meta. */
export const DIAS_POR_TRAMO = 90;
/**
 * El diario por anuncio (level=ad, time_increment=1) es mucho más pesado que el de campañas:
 * se pide en tramos de 7 días para no exceder el límite de datos de Meta.
 */
export const DIAS_POR_TRAMO_ANUNCIOS = 7;
const MS_DIA = 86_400_000;

const ACCION_COMPRA = "purchase";
const ACCION_COMPRA_PIXEL = "offsite_conversion.fb_pixel_purchase";
const ACCION_LEAD = "lead";
/**
 * Visitas a la página de destino. "omni_landing_page_view" es la MISMA conversión duplicada
 * (omnicanal): no se suma con esta.
 */
const ACCION_VISITA_DESTINO = "landing_page_view";

/**
 * Monedas sin decimales (offset 1 en la tabla de monedas de Meta): sus importes (presupuestos)
 * llegan ya en unidades enteras, no en céntimos. El resto llega en la unidad menor (÷100).
 * Lista recordada por el equipo, SIN VERIFICAR contra la documentación oficial de Meta
 * (developers.facebook.com, "Currency offset"). Si aparece una moneda más, añadirla aquí y en su test.
 */
export const MONEDAS_SIN_DECIMALES: ReadonlySet<string> = new Set([
  "JPY",
  "KRW",
  "CLP",
  "COP",
  "CRC",
  "VND",
  "IDR",
  "TWD",
  "HUF",
  "ISK",
  "PYG",
]);

type Accion = { action_type?: string; value?: string };
type FilaInsights = {
  date_start?: string;
  campaign_id?: string;
  campaign_name?: string;
  objective?: string;
  spend?: string;
  impressions?: string;
  reach?: string;
  inline_link_clicks?: string;
  actions?: Accion[];
  action_values?: Accion[];
  clicks?: string;
  ad_id?: string;
  ad_name?: string;
  adset_name?: string;
  instagram_profile_visits?: string;
  results?: { indicator?: string; values?: { value?: string }[] }[];
};
type CampanaMeta = {
  id?: string;
  name?: string;
  effective_status?: string;
  daily_budget?: string;
  lifetime_budget?: string;
};
type AnuncioMeta = {
  id?: string;
  name?: string;
  effective_status?: string;
  campaign_id?: string;
  preview_shareable_link?: string;
  creative?: {
    thumbnail_url?: string;
    effective_object_story_id?: string;
    instagram_permalink_url?: string;
  };
};
type Pagina<T> = { data?: T[]; paging?: { next?: string } };

/** Vacío o ausente = 0; no numérico = NaN y Zod lo rechaza. */
const num = (v: string | undefined | null): number =>
  v === undefined || v === null || v === "" ? 0 : Number(v);

/**
 * "purchase" y "offsite_conversion.fb_pixel_purchase" son la MISMA conversión contada por
 * separado: si existe la genérica se usa solo esa; si no, la del píxel. Nunca se suman.
 */
function valorDeCompra(lista: Accion[] | undefined): number {
  const por = (tipo: string) => lista?.find((a) => a.action_type === tipo);
  const elegida = por(ACCION_COMPRA) ?? por(ACCION_COMPRA_PIXEL);
  return elegida ? num(elegida.value) : 0;
}
const valorDeAccion = (lista: Accion[] | undefined, tipo: string): number =>
  num(lista?.find((a) => a.action_type === tipo)?.value);

/** results[0]: valor de values[0] e indicador. Sin valor (ausente o vacío) = 0 y "". */
function resultadoDe(resultados: FilaInsights["results"]): { valor: number; indicador: string } {
  const primero = resultados?.[0];
  const valor = primero?.values?.[0]?.value;
  if (valor === undefined || valor === null || valor === "") return { valor: 0, indicador: "" };
  return { valor: Number(valor), indicador: primero?.indicator ?? "" };
}

const ESTADOS: Record<string, MetaEstadoCampana> = {
  ACTIVE: "activa",
  PAUSED: "en_pausa",
  CAMPAIGN_PAUSED: "en_pausa",
  ADSET_PAUSED: "en_pausa",
  ARCHIVED: "archivada",
  DELETED: "archivada",
  WITH_ISSUES: "con_problemas",
  DISAPPROVED: "con_problemas",
};

/** Convierte un importe de Meta (string en unidad menor) a unidades de la moneda. */
export function importeDeMeta(valor: string | undefined, moneda: string): number {
  const n = num(valor);
  return MONEDAS_SIN_DECIMALES.has(moneda) ? n : n / 100;
}

/** null (con aviso sin datos de Meta) si la campaña no trae un id válido. */
export function mapearCampana(c: CampanaMeta, moneda: string): MetaCampana | null {
  if (!/^\d{1,30}$/.test(c.id ?? "")) {
    console.warn("[meta-ads] campaña sin id descartada");
    return null;
  }
  const diario = importeDeMeta(c.daily_budget, moneda);
  const total = importeDeMeta(c.lifetime_budget, moneda);
  let presupuesto: MetaPresupuesto;
  if (diario > 0) presupuesto = { tipo: "diario", importe: diario };
  else if (total > 0) presupuesto = { tipo: "total", importe: total };
  else presupuesto = { tipo: "conjuntos" };
  return {
    campanaId: c.id ?? "",
    nombre: c.name ?? "",
    estado: ESTADOS[c.effective_status ?? ""] ?? "otro",
    presupuesto,
  };
}

/** Métricas que comparten la fila diaria por campaña y el total por anuncio (misma lógica). */
function metricasComunes(f: FilaInsights) {
  const resultado = resultadoDe(f.results);
  return {
    gasto: num(f.spend),
    impresiones: num(f.impressions),
    alcance: num(f.reach),
    clicsEnlace: num(f.inline_link_clicks),
    compras: valorDeCompra(f.actions),
    valorCompras: valorDeCompra(f.action_values),
    clics: num(f.clicks),
    resultados: resultado.valor,
    tipoResultado: resultado.indicador,
  };
}

/** Total de un anuncio en un rango; null si no tuvo impresiones ni gasto (se omite). */
export function mapearAnuncioPeriodo(
  f: FilaInsights,
  desde: string,
  hasta: string,
): MetaAnuncioPeriodo | null {
  if (!f.ad_id || !f.campaign_id) {
    console.warn("[meta-ads] anuncio sin ad_id o campaign_id descartado");
    return null;
  }
  const m = metricasComunes(f);
  if (m.impresiones === 0 && m.gasto === 0) return null;
  return {
    anuncioId: f.ad_id,
    anuncio: f.ad_name ?? "",
    conjunto: f.adset_name ?? "",
    campanaId: f.campaign_id,
    desde,
    hasta,
    ...m,
  };
}

/** Fila de un anuncio en un día; null si no tuvo impresiones ni gasto o falta algún id (se omite). */
export function mapearAnuncioDiario(f: FilaInsights): MetaAnuncioDiario | null {
  if (!f.ad_id || !f.campaign_id || !f.date_start) {
    console.warn("[meta-ads] fila diaria de anuncio sin ad_id, campaign_id o fecha descartada");
    return null;
  }
  const m = metricasComunes(f);
  if (m.impresiones === 0 && m.gasto === 0) return null;
  return {
    fecha: f.date_start,
    anuncioId: f.ad_id,
    anuncio: f.ad_name ?? "",
    conjunto: f.adset_name ?? "",
    campanaId: f.campaign_id,
    ...m,
  };
}

/**
 * Miniatura solo si es una URL https de como mucho 2048 caracteres, sin credenciales y de
 * fbcdn.net (o un subdominio); si no, null.
 */
function miniaturaValida(url: string | undefined): string | null {
  if (!url || url.length > MAX_LARGO_MINIATURA) return null;
  try {
    const u = new URL(url);
    const hostOk = u.hostname === "fbcdn.net" || u.hostname.endsWith(".fbcdn.net");
    return u.protocol === "https:" && u.username === "" && u.password === "" && hostOk ? url : null;
  } catch {
    return null;
  }
}

/** Enlace a la publicación solo si cumple el contrato (https, sin credenciales, host de Meta); si no, null. */
function enlaceValido(url: string | undefined): string | null {
  const r = UrlPublicacionMeta.safeParse(url);
  return r.success ? r.data : null;
}

export function mapearAnuncio(a: AnuncioMeta, urlGrande?: string): MetaAnuncio | null {
  if (!a.id || !a.campaign_id) {
    console.warn("[meta-ads] anuncio sin id o campaign_id descartado");
    return null;
  }
  return {
    anuncioId: a.id,
    nombre: a.name ?? "",
    campanaId: a.campaign_id,
    estado: ESTADOS[a.effective_status ?? ""] ?? "otro",
    miniatura: miniaturaValida(a.creative?.thumbnail_url),
    miniaturaGrande: miniaturaValida(urlGrande),
    enlaces: {
      instagram: enlaceValido(a.creative?.instagram_permalink_url),
      // Solo si el id es "pagina_post": nunca se arma una URL con texto libre de Meta.
      facebook: /^\d{1,30}_\d{1,30}$/.test(a.creative?.effective_object_story_id ?? "")
        ? enlaceValido(`https://www.facebook.com/${a.creative?.effective_object_story_id}`)
        : null,
      vistaPrevia: enlaceValido(a.preview_shareable_link),
    },
  };
}

export function mapearFila(f: FilaInsights): MetaAdsFilaDiaria {
  return {
    fecha: f.date_start ?? "",
    campanaId: f.campaign_id ?? "",
    campana: f.campaign_name ?? "",
    objetivo: f.objective ?? "",
    ...metricasComunes(f),
    leads: valorDeAccion(f.actions, ACCION_LEAD),
    visitasPaginaDestino: valorDeAccion(f.actions, ACCION_VISITA_DESTINO),
    visitasPerfilInstagram: num(f.instagram_profile_visits),
  };
}

/** Une filas con la misma (fecha, campaña) para que el contrato salga sin claves repetidas. */
export function agruparDuplicadas(filas: MetaAdsFilaDiaria[]): MetaAdsFilaDiaria[] {
  const mapa = new Map<string, MetaAdsFilaDiaria>();
  for (const f of filas) {
    const clave = `${f.fecha}|${f.campanaId}`;
    const previa = mapa.get(clave);
    if (!previa) {
      mapa.set(clave, { ...f });
      continue;
    }
    previa.gasto += f.gasto;
    previa.impresiones += f.impresiones;
    previa.alcance += f.alcance;
    previa.clicsEnlace += f.clicsEnlace;
    previa.compras += f.compras;
    previa.valorCompras += f.valorCompras;
    previa.leads += f.leads;
    previa.clics += f.clics;
    previa.visitasPaginaDestino += f.visitasPaginaDestino;
    previa.visitasPerfilInstagram += f.visitasPerfilInstagram;
    previa.resultados += f.resultados;
    if (!previa.tipoResultado) previa.tipoResultado = f.tipoResultado;
  }
  return [...mapa.values()];
}

/** Parte [desde, hasta] en tramos consecutivos de como máximo `dias` días. */
export function partirRango(desde: string, hasta: string, dias = DIAS_POR_TRAMO) {
  const tramos: { desde: string; hasta: string }[] = [];
  const fin = Date.parse(`${hasta}T00:00:00Z`);
  for (let ini = Date.parse(`${desde}T00:00:00Z`); ini <= fin; ini += dias * MS_DIA) {
    const finTramo = Math.min(ini + (dias - 1) * MS_DIA, fin);
    tramos.push({
      desde: new Date(ini).toISOString().slice(0, 10),
      hasta: new Date(finTramo).toISOString().slice(0, 10),
    });
  }
  return tramos;
}

function resumenZod(error: ZodError): ErrorMetaAds {
  return new ErrorMetaAds(
    "Meta devolvió datos con un formato inesperado y se descartaron: " +
      error.issues
        .slice(0, 3)
        .map((i) => i.path.join(".") + ": " + i.message)
        .join("; "),
    "formato",
  );
}

/** FuenteMetaAds + datos de la cuenta (para decidir el rango en su zona horaria antes de pedir insights). */
export interface FuenteMetaAdsExtendida extends FuenteMetaAds {
  obtenerCuenta(cuentaId: string): Promise<{ moneda: string; zonaHoraria: string }>;
}

/**
 * Peticiones a la Graph API por obtenerDiario (cuenta con 365 días de histórico y los 5 presets):
 *  1 (datos de la cuenta) + 1 (lista de campañas, 1 página por cada 100) + ceil(días/90) de
 *  insights diarios (5) + hasta 12 de alcance de cuenta (histórico + 10 rangos de presets +
 *  el rango diario, sin repetir) + hasta 5 de alcance por campaña = unas 24, más paginación.
 * Concurrencia real: las de alcance (cuenta + campañas, hasta 17) pasan por UN limitador de 4;
 * a eso se suman la cadena secuencial de insights, la de cuenta y la de campañas: máx. ~7 en vuelo.
 * No se usa la Batch API de Meta: obliga a POST con token en el cuerpo y a reensamblar la
 * paginación y los errores por elemento.
 */
export function crearFuenteMetaAds(
  entrada?: string | CredencialMetaCliente,
): FuenteMetaAdsExtendida {
  // Un objeto es la credencial propia de un cliente; un string (o nada) es la de la agencia.
  const origen: OrigenCredencialMeta = typeof entrada === "object" ? "cliente" : "agencia";
  const credencial =
    typeof entrada === "object" ? entrada.token : (entrada ?? env().META_SYSTEM_USER_TOKEN);
  if (!credencial) {
    throw new ErrorMetaAds(
      "Falta configurar META_SYSTEM_USER_TOKEN: el token del usuario del sistema de Meta.",
      "credenciales",
    );
  }
  // HMAC del token con el secreto de la app: no revela el token. Se añade a TODAS las peticiones.
  const appsecretProof =
    typeof entrada === "object" && entrada.appSecret
      ? createHmac("sha256", entrada.appSecret).update(credencial).digest("hex")
      : null;

  /** GET a la Graph API. El token va solo en la cabecera, nunca en la URL. */
  async function pedir<T>(urlEntrada: URL): Promise<T> {
    const url = new URL(urlEntrada);
    if (appsecretProof) url.searchParams.set("appsecret_proof", appsecretProof);
    let respuesta: Response;
    try {
      respuesta = await fetch(url, {
        redirect: "error",
        headers: { Authorization: `Bearer ${credencial}`, Accept: "application/json" },
        signal: AbortSignal.timeout(TIEMPO_MAX_MS),
      });
    } catch {
      throw new ErrorMetaAds(
        "No se pudo conectar con la API de Meta (red o tiempo de espera agotado).",
        "red",
      );
    }
    let cuerpo: unknown;
    try {
      cuerpo = await respuesta.json();
    } catch {
      if (!respuesta.ok) throw traducirErrorMeta(respuesta.status, null, origen);
      throw new ErrorMetaAds("Meta devolvió una respuesta que no es JSON.", "formato");
    }
    if (!respuesta.ok) throw traducirErrorMeta(respuesta.status, cuerpo as never, origen);
    return cuerpo as T;
  }

  const construir = (ruta: string, params: Record<string, string>) => {
    const url = new URL(`${BASE}${ruta}`);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    return url;
  };

  /** Sigue paging.next. Solo se acepta el mismo origen y se quita cualquier access_token. */
  async function pedirTodo<T>(inicial: URL): Promise<T[]> {
    const todo: T[] = [];
    let url: URL | null = inicial;
    for (let i = 0; i < MAX_PAGINAS && url; i++) {
      const pagina: Pagina<T> = await pedir<Pagina<T>>(url);
      todo.push(...(pagina.data ?? []));
      const siguiente: string | undefined = pagina.paging?.next;
      if (!siguiente) return todo;
      let proxima: URL;
      try {
        proxima = new URL(siguiente);
      } catch {
        throw new ErrorMetaAds("Meta devolvió un enlace de paginación no válido.", "formato");
      }
      if (proxima.origin !== ORIGEN) {
        throw new ErrorMetaAds("Meta devolvió un enlace de paginación no válido.", "formato");
      }
      proxima.searchParams.delete("access_token");
      proxima.searchParams.delete("appsecret_proof"); // pedir() lo vuelve a poner
      url = proxima;
    }
    throw new ErrorMetaAds(
      "Meta devolvió demasiadas páginas de resultados (se alcanzó el máximo). " +
        "No se guardó nada para evitar datos incompletos; acorta el rango.",
      "limite",
    );
  }

  const rango = (desde: string, hasta: string) => JSON.stringify({ since: desde, until: hasta });

  async function alcanceDe(cuenta: string, desde: string, hasta: string): Promise<number> {
    const filas = await pedirTodo<{ reach?: string }>(
      construir(`/act_${cuenta}/insights`, {
        level: "account",
        fields: "reach",
        time_range: rango(desde, hasta),
      }),
    );
    return num(filas[0]?.reach);
  }

  /** Alcance exacto por campaña en un rango (sin time_increment: el diario nunca se suma). */
  async function alcancePorCampanaDe(
    cuenta: string,
    desde: string,
    hasta: string,
  ): Promise<MetaAlcanceCampana[]> {
    const filas = await pedirTodo<{ campaign_id?: string; reach?: string }>(
      construir(`/act_${cuenta}/insights`, {
        level: "campaign",
        fields: "campaign_id,reach",
        time_range: rango(desde, hasta),
        limit: "500",
      }),
    );
    const porCampana = new Map<string, MetaAlcanceCampana>();
    for (const f of filas) {
      if (!f.campaign_id || porCampana.has(f.campaign_id)) continue;
      porCampana.set(f.campaign_id, {
        campanaId: f.campaign_id,
        desde,
        hasta,
        alcance: num(f.reach),
      });
    }
    return [...porCampana.values()];
  }

  /** Totales por anuncio de un rango (level=ad, sin time_increment); sin anuncios a cero. */
  async function anunciosPorRangoDe(
    cuenta: string,
    desde: string,
    hasta: string,
  ): Promise<MetaAnuncioPeriodo[]> {
    const filas = await pedirTodo<FilaInsights>(
      construir(`/act_${cuenta}/insights`, {
        level: "ad",
        fields:
          "ad_id,ad_name,adset_name,campaign_id,spend,impressions,reach,inline_link_clicks,clicks,actions,action_values,results",
        time_range: rango(desde, hasta),
        limit: "500",
      }),
    );
    const porAnuncio = new Map<string, MetaAnuncioPeriodo>();
    for (const f of filas) {
      const a = mapearAnuncioPeriodo(f, desde, hasta);
      if (a && !porAnuncio.has(a.anuncioId)) porAnuncio.set(a.anuncioId, a);
    }
    return [...porAnuncio.values()];
  }

  /**
   * Diario por anuncio de un rango (level=ad, time_increment=1), en tramos de 7 días con
   * paginación. Omite los días sin actividad; una misma (fecha, anuncio) solo cuenta una vez.
   */
  async function anunciosDiarioDe(
    cuenta: string,
    desde: string,
    hasta: string,
    limitar: <T>(tarea: () => Promise<T>) => Promise<T>,
  ): Promise<MetaAnuncioDiario[]> {
    const porTramo = await Promise.all(
      partirRango(desde, hasta, DIAS_POR_TRAMO_ANUNCIOS).map((t) =>
        limitar(() =>
          pedirTodo<FilaInsights>(
            construir(`/act_${cuenta}/insights`, {
              level: "ad",
              time_increment: "1",
              fields:
                "ad_id,ad_name,adset_name,campaign_id,spend,impressions,reach,inline_link_clicks,clicks,actions,action_values,results",
              time_range: rango(t.desde, t.hasta),
              limit: "500",
            }),
          ),
        ),
      ),
    );
    const porClave = new Map<string, MetaAnuncioDiario>();
    for (const f of porTramo.flat()) {
      const a = mapearAnuncioDiario(f);
      if (a && !porClave.has(`${a.fecha}|${a.anuncioId}`)) {
        porClave.set(`${a.fecha}|${a.anuncioId}`, a);
      }
    }
    return [...porClave.values()];
  }

  /** Datos de los anuncios por lotes de 50 ids (`?ids=` está obsoleto). Los que Meta no devuelve quedan fuera. */
  async function datosDeAnuncios(
    cuenta: string,
    ids: string[],
    limitar: <T>(tarea: () => Promise<T>) => Promise<T>,
  ): Promise<MetaAnuncio[]> {
    const lotes: string[][] = [];
    for (let i = 0; i < ids.length; i += IDS_POR_LOTE_ANUNCIOS) {
      lotes.push(ids.slice(i, i + IDS_POR_LOTE_ANUNCIOS));
    }
    // Sin el filtro de estado /ads solo devuelve activos y en pausa. Va DENTRO de filtering: como
    // parámetro aparte junto al filtro por id Meta responde 400 (verificado con la sonda, v26.0).
    const filtroDe = (lote: string[]) =>
      JSON.stringify([
        { field: "id", operator: "IN", value: lote },
        { field: "effective_status", operator: "IN", value: ESTADOS_EFECTIVOS_ANUNCIO },
      ]);
    const pedirLote = (lote: string[], fields: string) =>
      limitar(() =>
        pedirTodo<AnuncioMeta>(
          construir(`/act_${cuenta}/ads`, { fields, filtering: filtroDe(lote), limit: "100" }),
        ),
      );
    const porLote = await Promise.all(
      lotes.map(async (lote) => {
        const [datos, grandes] = await Promise.all([
          pedirLote(lote, CAMPOS_ANUNCIO),
          // La miniatura grande es accesoria: si falla, el lote se queda sin ella (salvo token o permisos).
          pedirLote(lote, CAMPOS_MINIATURA_GRANDE).catch((error: unknown) => {
            if (
              error instanceof ErrorMetaAds &&
              (error.tipo === "credenciales" || error.tipo === "permisos")
            ) {
              throw error;
            }
            console.warn("[meta-ads] no se pudieron pedir las miniaturas grandes de un lote");
            return [] as AnuncioMeta[];
          }),
        ]);
        const urlGrande = new Map(grandes.map((g) => [g.id, g.creative?.thumbnail_url]));
        return datos.map((a) => ({ a, grande: a.id ? urlGrande.get(a.id) : undefined }));
      }),
    );
    const porId = new Map<string, MetaAnuncio>();
    for (const { a, grande } of porLote.flat()) {
      const mapeado = mapearAnuncio(a, grande);
      if (mapeado && !porId.has(mapeado.anuncioId)) porId.set(mapeado.anuncioId, mapeado);
    }
    return [...porId.values()];
  }

  return {
    async obtenerCuenta(cuentaId) {
      const cuenta = MetaCuentaId.safeParse(cuentaId);
      if (!cuenta.success) {
        throw new ErrorMetaAds("ID de cuenta publicitaria inválido.", "formato");
      }
      const info = await pedir<{ currency?: string; timezone_name?: string }>(
        construir(`/act_${cuenta.data}`, { fields: "currency,timezone_name" }),
      );
      return { moneda: info.currency ?? "", zonaHoraria: info.timezone_name ?? "" };
    },

    async listarCuentas() {
      try {
        const filas = await pedirTodo<{
          account_id?: string;
          name?: string;
          currency?: string;
          business?: { name?: string };
        }>(
          construir("/me/adaccounts", {
            fields: "account_id,name,currency,business{name}",
            limit: "100",
          }),
        );
        const validas: MetaCuentaPublicitaria[] = [];
        for (const c of filas) {
          const r = MetaCuentaPublicitaria.safeParse({
            id: c.account_id ?? "",
            nombre: c.name ?? "",
            moneda: c.currency ?? "",
            negocio: c.business?.name ?? null,
          });
          if (r.success) validas.push(r.data);
          else {
            console.warn("[meta-ads] cuenta publicitaria descartada por datos inválidos", {
              cuenta: typeof c.account_id === "string" ? c.account_id.slice(0, 20) : undefined,
              problemas: r.error.issues.slice(0, 3).map((i) => i.path.join(".") + ": " + i.message),
            });
          }
        }
        return validas;
      } catch (error) {
        if (error instanceof ZodError) throw resumenZod(error);
        throw error;
      }
    },

    async obtenerDiario(consultaEntrada) {
      let consulta: MetaAdsConsulta;
      try {
        consulta = MetaAdsConsulta.parse(consultaEntrada);
      } catch (error) {
        throw error instanceof ZodError ? resumenZod(error) : error;
      }
      const cuenta = consulta.cuentaId;
      // Un solo limitador para el alcance de cuenta y el de campañas.
      const limitarAlcance = crearLimitador(CONCURRENCIA_ALCANCE);
      try {
        const rangoDiario = consulta.rangoAnunciosDiario;
        const [
          cuentaInfo,
          filasInsights,
          alcances,
          campanasMeta,
          alcancesCampana,
          anunciosRangos,
          anunciosDiario,
        ] = await Promise.all([
          pedir<{ currency?: string; timezone_name?: string }>(
            construir(`/act_${cuenta}`, { fields: "currency,timezone_name" }),
          ),
          // Secuencial: tramos de 90 días para no pedir demasiado a Meta de una vez.
          (async () => {
            const filas: FilaInsights[] = [];
            for (const t of partirRango(consulta.desde, consulta.hasta)) {
              filas.push(
                ...(await pedirTodo<FilaInsights>(
                  construir(`/act_${cuenta}/insights`, {
                    level: "campaign",
                    time_increment: "1",
                    time_range: rango(t.desde, t.hasta),
                    fields:
                      "campaign_id,campaign_name,objective,spend,impressions,reach,inline_link_clicks,actions,action_values,clicks,instagram_profile_visits,results",
                    limit: "500",
                  }),
                )),
              );
            }
            return filas;
          })(),
          // Sin repetir: no se pide dos veces el mismo desde/hasta.
          Promise.all(
            rangosUnicos([
              { desde: consulta.desde, hasta: consulta.hasta },
              ...consulta.rangosAlcance,
            ]).map((r) =>
              limitarAlcance(async () => ({
                desde: r.desde,
                hasta: r.hasta,
                alcance: await alcanceDe(cuenta, r.desde, r.hasta),
              })),
            ),
          ),
          pedirTodo<CampanaMeta>(
            construir(`/act_${cuenta}/campaigns`, {
              fields: "id,name,effective_status,daily_budget,lifetime_budget",
              limit: "100",
            }),
          ),
          Promise.all(
            rangosUnicos(consulta.rangosAlcanceCampanas ?? []).map((r) =>
              limitarAlcance(() => alcancePorCampanaDe(cuenta, r.desde, r.hasta)),
            ),
          ),
          Promise.all(
            rangosUnicos(consulta.rangosAlcanceCampanas ?? []).map((r) =>
              limitarAlcance(() => anunciosPorRangoDe(cuenta, r.desde, r.hasta)),
            ),
          ),
          rangoDiario
            ? anunciosDiarioDe(cuenta, rangoDiario.desde, rangoDiario.hasta, limitarAlcance)
            : Promise.resolve([] as MetaAnuncioDiario[]),
        ]);
        const anunciosPorRango = anunciosRangos.flat();
        // /ads se pide para la unión de ids de los totales por rango y del diario.
        const idsAnuncios = [
          ...new Set([
            ...anunciosPorRango.map((a) => a.anuncioId),
            ...anunciosDiario.map((a) => a.anuncioId),
          ]),
        ];
        const anuncios = await datosDeAnuncios(cuenta, idsAnuncios, limitarAlcance);
        const moneda = cuentaInfo.currency ?? "";

        return MetaAdsSnapshot.parse({
          cuentaId: cuenta,
          moneda,
          zonaHoraria: cuentaInfo.timezone_name ?? "",
          desde: consulta.desde,
          hasta: consulta.hasta,
          filas: agruparDuplicadas(filasInsights.map(mapearFila)),
          alcancePorRango: alcances,
          campanas: campanasMeta
            .map((c) => mapearCampana(c, moneda))
            .filter((c): c is MetaCampana => c !== null),
          alcancePorCampana: alcancesCampana.flat(),
          anunciosPorRango,
          anuncios,
          anunciosDiario,
          coberturaAnunciosDiario: rangoDiario ?? null,
          obtenidoEn: new Date().toISOString(),
        });
      } catch (error) {
        if (error instanceof ZodError) throw resumenZod(error);
        if (error instanceof ErrorMetaAds) throw error;
        throw new ErrorMetaAds("Error inesperado al consultar la API de Meta.", "desconocido");
      }
    },
  };
}
