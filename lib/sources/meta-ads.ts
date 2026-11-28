import "server-only";

import { ZodError } from "zod";
import {
  type FuenteMetaAds,
  MetaAdsConsulta,
  type MetaAdsFilaDiaria,
  MetaAdsSnapshot,
  MetaCuentaId,
  MetaCuentaPublicitaria,
} from "@/lib/contracts";
import { env } from "@/lib/env";
import { ErrorMetaAds, traducirErrorMeta } from "./meta-ads-errores";

/** Versión de la Graph API (estable; changelog de Meta: v27.0 salió el 2026-11-04, v26.0 el 2026-07-29). */
export const VERSION_GRAPH_API = "v26.0";
const ORIGEN = "https://graph.facebook.com";
const BASE = `${ORIGEN}/${VERSION_GRAPH_API}`;
const TIEMPO_MAX_MS = 30_000;
/** Tope de seguridad contra bucles de paginación. */
const MAX_PAGINAS = 50;
/** El insights diario se pide en tramos de este tamaño para no exceder el límite de datos de Meta. */
export const DIAS_POR_TRAMO = 90;
const MS_DIA = 86_400_000;

const ACCION_COMPRA = "purchase";
const ACCION_COMPRA_PIXEL = "offsite_conversion.fb_pixel_purchase";
const ACCION_LEAD = "lead";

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

export function mapearFila(f: FilaInsights): MetaAdsFilaDiaria {
  return {
    fecha: f.date_start ?? "",
    campanaId: f.campaign_id ?? "",
    campana: f.campaign_name ?? "",
    objetivo: f.objective ?? "",
    gasto: num(f.spend),
    impresiones: num(f.impressions),
    alcance: num(f.reach),
    clicsEnlace: num(f.inline_link_clicks),
    compras: valorDeCompra(f.actions),
    valorCompras: valorDeCompra(f.action_values),
    leads: valorDeAccion(f.actions, ACCION_LEAD),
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

export function crearFuenteMetaAds(token?: string): FuenteMetaAdsExtendida {
  const credencial = token ?? env().META_SYSTEM_USER_TOKEN;
  if (!credencial) {
    throw new ErrorMetaAds(
      "Falta configurar META_SYSTEM_USER_TOKEN: el token del usuario del sistema de Meta.",
      "credenciales",
    );
  }

  /** GET a la Graph API. El token va solo en la cabecera, nunca en la URL. */
  async function pedir<T>(url: URL): Promise<T> {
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
      if (!respuesta.ok) throw traducirErrorMeta(respuesta.status, null);
      throw new ErrorMetaAds("Meta devolvió una respuesta que no es JSON.", "formato");
    }
    if (!respuesta.ok) throw traducirErrorMeta(respuesta.status, cuerpo as never);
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
      try {
        const [cuentaInfo, filasInsights, alcances] = await Promise.all([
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
                      "campaign_id,campaign_name,objective,spend,impressions,reach,inline_link_clicks,actions,action_values",
                    limit: "500",
                  }),
                )),
              );
            }
            return filas;
          })(),
          // Sin repetir: no se pide dos veces el mismo desde/hasta.
          Promise.all(
            [
              ...new Map(
                [{ desde: consulta.desde, hasta: consulta.hasta }, ...consulta.rangosAlcance].map(
                  (r) => [`${r.desde}|${r.hasta}`, { desde: r.desde, hasta: r.hasta }] as const,
                ),
              ).values(),
            ].map(async (r) => ({ ...r, alcance: await alcanceDe(cuenta, r.desde, r.hasta) })),
          ),
        ]);

        return MetaAdsSnapshot.parse({
          cuentaId: cuenta,
          moneda: cuentaInfo.currency ?? "",
          zonaHoraria: cuentaInfo.timezone_name ?? "",
          desde: consulta.desde,
          hasta: consulta.hasta,
          filas: agruparDuplicadas(filasInsights.map(mapearFila)),
          alcancePorRango: alcances,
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
