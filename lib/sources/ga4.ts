import "server-only";

import { AnalyticsAdminServiceClient } from "@google-analytics/admin";
import { BetaAnalyticsDataClient } from "@google-analytics/data";
import { ZodError } from "zod";
import {
  type FuenteGa4,
  Ga4Consulta,
  type Ga4FilaDiaria,
  type Ga4Pagina,
  type Ga4Propiedad,
  Ga4Rango,
  Ga4Snapshot,
  Ga4UsuariosRango,
} from "@/lib/contracts";
import { ErrorGa4 } from "./ga4-errores";
import { crearAuthClientGoogle } from "./google-credenciales";

const FILAS_POR_PAGINA = 100_000;
/** Tope de seguridad contra bucles de paginación. */
const MAX_PAGINAS = 50;
/** Páginas más vistas que se piden a GA4 (el contrato admite hasta 100). */
const LIMITE_PAGINAS = 100;

type ValorGoogle = { value?: string | null } | null | undefined;
type FilaGoogle = { dimensionValues?: ValorGoogle[] | null; metricValues?: ValorGoogle[] | null };

function hostDe(url: unknown): string | undefined {
  try {
    return url ? new URL(String(url)).host : undefined;
  } catch {
    return undefined;
  }
}

/** Traduce un error de las librerías de Google a un ErrorGa4 en español. */
export function traducirErrorGoogle(error: unknown, propiedadId?: string): Error {
  if (error instanceof ErrorGa4) return error;
  if (error instanceof ZodError) {
    return new ErrorGa4(
      "GA4 devolvió datos con un formato inesperado y se descartaron: " +
        error.issues
          .slice(0, 3)
          .map((i) => i.path.join(".") + ": " + i.message)
          .join("; "),
      "otro",
    );
  }
  const e = error as
    | {
        name?: string;
        code?: number | string;
        message?: string;
        response?: { status?: number };
        config?: { url?: unknown };
      }
    | undefined;
  const texto = String(e?.message ?? "");
  // gaxios usa strings ("403") y gRPC números: se compara siempre como número.
  const codigo = Number(e?.code);
  const propiedad = propiedadId ? ` ${propiedadId}` : "";

  if (
    /iam\.serviceAccounts|getAccessToken|sts\.googleapis\.com|workloadIdentityPools/i.test(texto)
  ) {
    return new ErrorGa4(
      "Falló la autenticación con Google (Workload Identity Federation o suplantación de la cuenta de servicio). " +
        "Revisa el pool y el proveedor de identidad, GCP_SERVICE_ACCOUNT_EMAIL y que la identidad tenga el rol " +
        "Service Account Token Creator sobre la cuenta de servicio.",
      "credenciales",
    );
  }
  // @vercel/oidc: sin cabecera x-vercel-oidc-token (OIDC Federation desactivado en el proyecto).
  if (
    /x-vercel-oidc-token|VercelOidcTokenError|OIDC token/i.test(texto) ||
    e?.name === "VercelOidcTokenError"
  ) {
    return new ErrorGa4(
      "Vercel no entregó el token OIDC a la función. Activa OIDC Federation (modo Team) en " +
        "Settings → Security del proyecto en Vercel y vuelve a desplegar.",
      "credenciales",
    );
  }
  // Rechazo de STS al canjear el token de Vercel (google-auth-library: "Error code <código>: …").
  // Solo se muestra el código OAuth, que es un identificador fijo y no lleva secretos.
  const codigoOauth = /Error code ([a-z_]+)/i.exec(texto)?.[1];
  if (codigoOauth) {
    return new ErrorGa4(
      `Google rechazó el token de Vercel (${codigoOauth}). Revisa el proveedor de Workload Identity ` +
        "(emisor, audiencia y condición con el equipo y el proyecto de Vercel) y que OIDC Federation " +
        "esté en modo Team.",
      "credenciales",
    );
  }
  if (/quota project/i.test(texto)) {
    return new ErrorGa4(
      "Las credenciales locales no tienen proyecto de cuota. Ejecuta: " +
        "gcloud auth application-default set-quota-project <PROYECTO>",
      "credenciales",
    );
  }
  if (/could not load the default credentials/i.test(texto)) {
    return new ErrorGa4(
      "No hay credenciales de Google en este equipo. Ejecuta: " +
        "gcloud auth application-default login --impersonate-service-account=<CUENTA_DE_SERVICIO>",
      "credenciales",
    );
  }
  if (/SERVICE_DISABLED|has not been used in project|API has not been enabled/i.test(texto)) {
    return new ErrorGa4(
      "La API de Google Analytics no está habilitada en el proyecto de Google Cloud. " +
        "Habilita Google Analytics Data API y Google Analytics Admin API.",
      "api-deshabilitada",
    );
  }
  if (codigo === 8 || /RESOURCE_EXHAUSTED|quota/i.test(texto)) {
    return new ErrorGa4(
      "Se agotó la cuota de la API de Google Analytics. Inténtalo de nuevo en unos minutos.",
      "cuota",
    );
  }
  if (codigo === 7 || codigo === 403 || /PERMISSION_DENIED|permission/i.test(texto)) {
    return new ErrorGa4(
      `La cuenta de servicio no tiene acceso a la propiedad GA4${propiedad}. ` +
        "Añádela como Lector en Admin → Acceso a la propiedad.",
      "permiso",
    );
  }
  if (
    codigo === 16 ||
    codigo === 401 ||
    /UNAUTHENTICATED|invalid_grant|invalid_token/i.test(texto)
  ) {
    return new ErrorGa4(
      "Google rechazó las credenciales. Revisa la configuración de Workload Identity Federation " +
        "(o, en local, vuelve a ejecutar el comando de gcloud).",
      "credenciales",
    );
  }
  // Host de la petición que falló (gaxios: config.url). Es fijo de Google, no lleva datos.
  const origen = hostDe(e?.config?.url);
  if (codigo === 404 || codigo === 5 || /NOT_FOUND/.test(texto)) {
    if (origen === "iamcredentials.googleapis.com" || /Gaia id not found/i.test(texto)) {
      return new ErrorGa4(
        "Google no encuentra la cuenta de servicio de GCP_SERVICE_ACCOUNT_EMAIL. Revisa que el email " +
          "en Vercel sea exactamente el de la cuenta (gcloud iam service-accounts list).",
        "credenciales",
      );
    }
    console.error("[ga4] no encontrado", { code: e?.code, origen });
    return new ErrorGa4(
      `Google respondió «no encontrado»${origen ? ` (${origen})` : ""}. Revisa ` +
        `GCP_SERVICE_ACCOUNT_EMAIL y GCP_PROJECT_NUMBER en Vercel y el ID de la propiedad GA4${propiedad}.`,
      "otro",
    );
  }
  // Sin clasificar: se registra lo mínimo para diagnosticar (nunca el mensaje, que puede traer datos).
  console.error("[ga4] error sin clasificar", {
    name: e?.name,
    code: e?.code,
    status: e?.response?.status,
    origen,
  });
  return new ErrorGa4("Error inesperado al consultar Google Analytics.", "otro");
}

/** Un valor vacío o ausente cuenta como 0; uno no numérico da NaN y Zod lo rechaza. */
const num = (v: ValorGoogle): number => {
  const bruto = v?.value;
  if (bruto === undefined || bruto === null || bruto === "") return 0;
  return Number(bruto);
};

/** "YYYYMMDD" → "YYYY-MM-DD". Si no cuadra, se devuelve tal cual y Zod lo rechazará. */
const fechaIso = (v: string): string =>
  /^\d{8}$/.test(v) ? `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}` : v;

function mapearFila(fila: FilaGoogle): Ga4FilaDiaria {
  const d = fila.dimensionValues ?? [];
  const m = fila.metricValues ?? [];
  return {
    fecha: fechaIso(d[0]?.value ?? ""),
    canal: d[1]?.value || "(not set)",
    campana: d[2]?.value || "(not set)",
    sesiones: num(m[0]),
    usuariosActivos: num(m[1]),
    usuariosNuevos: num(m[2]),
    sesionesConInteraccion: num(m[3]),
    eventosClave: num(m[4]),
    transacciones: num(m[5]),
    ingresos: num(m[6]),
    // El embudo llega de un informe aparte (ver EVENTOS_EMBUDO) y se fusiona después.
    vistasProducto: 0,
    agregadosCarrito: 0,
    agregadosFavoritos: 0,
    iniciosCheckout: 0,
    tiempoInteraccionSeg: num(m[7]),
  };
}

function mapearPagina(fila: FilaGoogle): Ga4Pagina {
  const d = fila.dimensionValues ?? [];
  const m = fila.metricValues ?? [];
  return {
    ruta: d[0]?.value || "(not set)",
    titulo: d[1]?.value || "(not set)",
    vistas: num(m[0]),
    usuariosActivos: num(m[1]),
    tiempoInteraccionSeg: num(m[2]),
  };
}

/**
 * GA4 puede devolver varias filas con la misma (fecha, canal, campaña), p. ej. al agrupar en
 * "(other)". Se suman para que el contrato salga sin claves duplicadas.
 * Ojo: usuariosActivos no es sumable (un usuario puede estar en varias filas); sumarlo es lo
 * único posible con estos datos y sobrestima en las filas agrupadas.
 */
export function agruparDuplicadas(filas: Ga4FilaDiaria[]): Ga4FilaDiaria[] {
  const mapa = new Map<string, Ga4FilaDiaria>();
  for (const f of filas) {
    const clave = JSON.stringify([f.fecha, f.canal, f.campana]);
    const previa = mapa.get(clave);
    if (!previa) {
      mapa.set(clave, { ...f });
      continue;
    }
    previa.sesiones += f.sesiones;
    previa.usuariosActivos += f.usuariosActivos;
    previa.usuariosNuevos += f.usuariosNuevos;
    previa.sesionesConInteraccion += f.sesionesConInteraccion;
    previa.eventosClave += f.eventosClave;
    previa.transacciones += f.transacciones;
    previa.ingresos += f.ingresos;
    previa.vistasProducto += f.vistasProducto;
    previa.agregadosCarrito += f.agregadosCarrito;
    previa.agregadosFavoritos += f.agregadosFavoritos;
    previa.iniciosCheckout += f.iniciosCheckout;
    previa.tiempoInteraccionSeg += f.tiempoInteraccionSeg;
  }
  return [...mapa.values()];
}

/**
 * Embudo de ecommerce. Vía elegida: UN informe aparte con eventCount por eventName (date × canal ×
 * campaña × eventName) filtrado a los 4 eventos, en vez de añadir addToCarts/checkouts al informe
 * principal. Motivos: (1) la semántica es exactamente el recuento de eventos para los 4 (view_item
 * y add_to_wishlist no tienen métrica propia con esa garantía); (2) si una dimensión de sesión fuese
 * incompatible con una métrica de ecommerce no se rompería el informe principal; (3) una sola
 * métrica (eventCount) para todo el embudo. Un evento que la propiedad no envía no aparece: vale 0.
 */
export const EVENTOS_EMBUDO: Record<
  string,
  "vistasProducto" | "agregadosCarrito" | "agregadosFavoritos" | "iniciosCheckout"
> = {
  view_item: "vistasProducto",
  add_to_cart: "agregadosCarrito",
  add_to_wishlist: "agregadosFavoritos",
  begin_checkout: "iniciosCheckout",
};

const claveFila = (fecha: string, canal: string, campana: string) =>
  JSON.stringify([fecha, canal, campana]);

/**
 * Fusiona el embudo (filas del informe de eventos: date, canal, campaña, eventName | eventCount)
 * en las filas diarias por clave día × canal × campaña. Una clave que solo aparece en el informe
 * de eventos entra con el resto de métricas a 0. Eventos desconocidos se ignoran.
 */
export function fusionarEmbudo(filas: Ga4FilaDiaria[], eventos: FilaGoogle[]): Ga4FilaDiaria[] {
  const mapa = new Map<string, Ga4FilaDiaria>();
  for (const f of filas) mapa.set(claveFila(f.fecha, f.canal, f.campana), f);
  for (const e of eventos) {
    const d = e.dimensionValues ?? [];
    const campo = EVENTOS_EMBUDO[d[3]?.value ?? ""];
    if (!campo) continue;
    const fecha = fechaIso(d[0]?.value ?? "");
    const canal = d[1]?.value || "(not set)";
    const campana = d[2]?.value || "(not set)";
    const clave = claveFila(fecha, canal, campana);
    let fila = mapa.get(clave);
    if (!fila) {
      fila = mapearFila({
        dimensionValues: [{ value: fecha }, { value: canal }, { value: campana }],
      });
      mapa.set(clave, fila);
    }
    fila[campo] += num(e.metricValues?.[0]);
  }
  return [...mapa.values()];
}

/** Rangos y propiedad para los totales exactos del tablero. */
export type ConsultaTotalesGa4 = {
  propiedadId: string;
  /** Rangos distintos de los que se quieren usuarios exactos (sin repetir). */
  rangos: Ga4Rango[];
  /** Rango del que se piden las páginas top. */
  rangoPaginas: Ga4Rango;
};

export type TotalesGa4 = {
  zonaHoraria: string;
  /** Un elemento por rango pedido, en el mismo orden. */
  usuarios: Ga4UsuariosRango[];
  /** Páginas top (máx. 100) de `rangoPaginas`. */
  paginas: Ga4Pagina[];
};

/** FuenteGa4 + informes agregados (usuarios exactos por rango y páginas del periodo actual). */
export interface FuenteGa4Extendida extends FuenteGa4 {
  obtenerTotales(consulta: ConsultaTotalesGa4): Promise<TotalesGa4>;
}

const CANAL_ORGANICO = "Organic Search";

/**
 * dateRanges por informe. La referencia REST no fija el tope; GA4 admite 4 por petición (dato
 * recordado, sin verificar en la documentación): se usa como tope conservador.
 */
export const MAX_DATE_RANGES = 4;
/** Documentado: "Each batch request is allowed up to 5 requests". */
export const MAX_INFORMES_POR_LOTE = 5;

const trozos = <T>(lista: T[], n: number): T[][] => {
  const r: T[][] = [];
  for (let i = 0; i < lista.length; i += n) r.push(lista.slice(i, i + n));
  return r;
};

/** Usuarios activos por rango a partir de un informe con la dimensión implícita dateRange. */
function usuariosPorIndice(filas: FilaGoogle[] | null | undefined, cantidad: number): number[] {
  const resultado = new Array<number>(cantidad).fill(0);
  for (const f of filas ?? []) {
    const m = /^date_range_(\d+)$/.exec(f.dimensionValues?.[0]?.value ?? "");
    const i = m ? Number(m[1]) : -1;
    if (i < 0 || i >= resultado.length) {
      throw new ErrorGa4("GA4 devolvió un informe de usuarios con un formato inesperado.", "otro");
    }
    resultado[i] = num(f.metricValues?.[0]);
  }
  return resultado;
}

export function crearFuenteGa4(): FuenteGa4Extendida {
  // Los clientes se crean al primer uso: no se toca Google al importar el módulo.
  let datos: BetaAnalyticsDataClient | undefined;
  let admin: AnalyticsAdminServiceClient | undefined;
  const clienteDatos = () =>
    (datos ??= new BetaAnalyticsDataClient({ authClient: crearAuthClientGoogle() }));
  const clienteAdmin = () =>
    (admin ??= new AnalyticsAdminServiceClient({ authClient: crearAuthClientGoogle() }));

  return {
    async obtenerTotales(consultaEntrada) {
      const propiedadId = Ga4Consulta.shape.propiedadId.parse(consultaEntrada.propiedadId);
      const rangos = consultaEntrada.rangos.map((r) => Ga4Rango.parse(r));
      const rangoPaginas = Ga4Rango.parse(consultaEntrada.rangoPaginas);
      const aDateRange = (r: Ga4Rango) => ({ startDate: r.desde, endDate: r.hasta });
      const grupos = trozos(rangos, MAX_DATE_RANGES);
      const filtroOrganico = {
        filter: {
          fieldName: "sessionDefaultChannelGroup",
          stringFilter: { matchType: "EXACT" as const, value: CANAL_ORGANICO },
        },
      };
      // Informes: usuarios (todos) por grupo, usuarios orgánicos por grupo y las páginas.
      const informesPedidos = [
        ...grupos.map((g) => ({
          dateRanges: g.map(aDateRange),
          metrics: [{ name: "activeUsers" }],
        })),
        ...grupos.map((g) => ({
          dateRanges: g.map(aDateRange),
          metrics: [{ name: "activeUsers" }],
          dimensionFilter: filtroOrganico,
        })),
        {
          dateRanges: [aDateRange(rangoPaginas)],
          dimensions: [{ name: "pagePath" }, { name: "pageTitle" }],
          metrics: [
            { name: "screenPageViews" },
            { name: "activeUsers" },
            { name: "userEngagementDuration" },
          ],
          orderBys: [{ metric: { metricName: "screenPageViews" }, desc: true }],
          limit: LIMITE_PAGINAS,
          keepEmptyRows: false,
        },
      ];
      try {
        // batchRunReports admite 5 informes: con 11 rangos son 7 informes = 2 llamadas.
        const informes: {
          rows?: FilaGoogle[] | null;
          metadata?: { timeZone?: string | null } | null;
        }[] = [];
        for (const lote of trozos(informesPedidos, MAX_INFORMES_POR_LOTE)) {
          const [respuesta] = await clienteDatos().batchRunReports({
            property: `properties/${propiedadId}`,
            requests: lote,
          });
          const recibidos = respuesta.reports ?? [];
          if (recibidos.length < lote.length) {
            throw new ErrorGa4("GA4 devolvió menos informes de los pedidos.", "otro");
          }
          informes.push(...recibidos);
        }
        const todos = grupos.flatMap((g, i) => usuariosPorIndice(informes[i]!.rows, g.length));
        const organicos = grupos.flatMap((g, i) =>
          usuariosPorIndice(informes[grupos.length + i]!.rows, g.length),
        );
        const usuarios = rangos.map((r, i) =>
          Ga4UsuariosRango.parse({
            ...r,
            usuariosActivos: todos[i],
            usuariosOrganicos: organicos[i],
          }),
        );
        const paginas = (informes[grupos.length * 2]!.rows ?? []).map(mapearPagina);
        return {
          zonaHoraria: informes[0]?.metadata?.timeZone ?? "",
          usuarios,
          paginas: Ga4Snapshot.shape.paginas.parse(paginas),
        };
      } catch (error) {
        throw traducirErrorGoogle(error, propiedadId);
      }
    },

    async listarPropiedades() {
      try {
        const resultado: Ga4Propiedad[] = [];
        for await (const cuenta of clienteAdmin().listAccountSummariesAsync(
          {},
          { autoPaginate: false },
        )) {
          for (const p of cuenta.propertySummaries ?? []) {
            resultado.push({
              id: (p.property ?? "").replace(/^properties\//, ""),
              nombre: p.displayName ?? "",
              cuenta: cuenta.displayName ?? "",
            });
          }
        }
        return resultado;
      } catch (error) {
        throw traducirErrorGoogle(error);
      }
    },

    async obtenerDiario(consultaEntrada) {
      const consulta = Ga4Consulta.parse(consultaEntrada);
      const property = `properties/${consulta.propiedadId}`;
      const dateRanges = [{ startDate: consulta.desde, endDate: consulta.hasta }];

      try {
        const filas: Ga4FilaDiaria[] = [];
        let moneda = "";
        let zonaHoraria = "";
        let offset = 0;
        let completo = false;
        for (let pagina = 0; pagina < MAX_PAGINAS; pagina++) {
          const [respuesta] = await clienteDatos().runReport({
            property,
            dateRanges,
            dimensions: [
              { name: "date" },
              { name: "sessionDefaultChannelGroup" },
              { name: "sessionCampaignName" },
            ],
            metrics: [
              { name: "sessions" },
              { name: "activeUsers" },
              { name: "newUsers" },
              { name: "engagedSessions" },
              { name: "keyEvents" },
              { name: "transactions" },
              { name: "purchaseRevenue" },
              { name: "userEngagementDuration" },
            ],
            limit: FILAS_POR_PAGINA,
            offset,
            keepEmptyRows: false,
          });
          moneda ||= respuesta.metadata?.currencyCode ?? "";
          zonaHoraria ||= respuesta.metadata?.timeZone ?? "";
          const recibidas = respuesta.rows ?? [];
          filas.push(...recibidas.map(mapearFila));
          offset += recibidas.length;
          // rowCount ausente = desconocido: se sigue hasta que una página venga incompleta.
          const conocido = respuesta.rowCount !== undefined && respuesta.rowCount !== null;
          const total = conocido ? Number(respuesta.rowCount) : Number.POSITIVE_INFINITY;
          const ultima = !conocido && recibidas.length < FILAS_POR_PAGINA;
          if (recibidas.length === 0 || offset >= total || ultima) {
            completo = true;
            break;
          }
        }

        if (!completo) {
          throw new ErrorGa4(
            "GA4 devolvió demasiadas filas para esta consulta (se alcanzó el máximo de páginas). " +
              "No se guardó nada para evitar datos incompletos; acorta el rango.",
            "otro",
          );
        }

        const [totales] = await clienteDatos().runReport({
          property,
          dateRanges,
          metrics: [{ name: "activeUsers" }],
        });
        const usuariosActivosTotales = num(totales.rows?.[0]?.metricValues?.[0]);

        // Páginas más vistas del rango (informe aparte: otra dimensión, no se combina con el diario).
        const [informePaginas] = await clienteDatos().runReport({
          property,
          dateRanges,
          dimensions: [{ name: "pagePath" }, { name: "pageTitle" }],
          metrics: [
            { name: "screenPageViews" },
            { name: "activeUsers" },
            { name: "userEngagementDuration" },
          ],
          orderBys: [{ metric: { metricName: "screenPageViews" }, desc: true }],
          limit: LIMITE_PAGINAS,
          keepEmptyRows: false,
        });
        const paginas = (informePaginas.rows ?? []).map(mapearPagina);

        // Embudo: informe aparte, paginado igual que el diario (una llamada si cabe en una página).
        const eventos: FilaGoogle[] = [];
        let offsetEventos = 0;
        let eventosCompletos = false;
        for (let pagina = 0; pagina < MAX_PAGINAS; pagina++) {
          const [informe] = await clienteDatos().runReport({
            property,
            dateRanges,
            dimensions: [
              { name: "date" },
              { name: "sessionDefaultChannelGroup" },
              { name: "sessionCampaignName" },
              { name: "eventName" },
            ],
            metrics: [{ name: "eventCount" }],
            dimensionFilter: {
              filter: {
                fieldName: "eventName",
                inListFilter: { values: Object.keys(EVENTOS_EMBUDO) },
              },
            },
            limit: FILAS_POR_PAGINA,
            offset: offsetEventos,
            keepEmptyRows: false,
          });
          const recibidas = informe.rows ?? [];
          eventos.push(...recibidas);
          offsetEventos += recibidas.length;
          const conocido = informe.rowCount !== undefined && informe.rowCount !== null;
          const total = conocido ? Number(informe.rowCount) : Number.POSITIVE_INFINITY;
          if (
            recibidas.length === 0 ||
            offsetEventos >= total ||
            (!conocido && recibidas.length < FILAS_POR_PAGINA)
          ) {
            eventosCompletos = true;
            break;
          }
        }
        if (!eventosCompletos) {
          throw new ErrorGa4(
            "GA4 devolvió demasiadas filas de eventos del embudo (se alcanzó el máximo de páginas). " +
              "No se guardó nada para evitar datos incompletos; acorta el rango.",
            "otro",
          );
        }

        // Datos externos = datos: se validan en el borde antes de entregarlos.
        return Ga4Snapshot.parse({
          propiedadId: consulta.propiedadId,
          moneda,
          zonaHoraria,
          desde: consulta.desde,
          hasta: consulta.hasta,
          filas: fusionarEmbudo(agruparDuplicadas(filas), eventos),
          paginas,
          usuariosActivosTotales,
          obtenidoEn: new Date().toISOString(),
        });
      } catch (error) {
        throw traducirErrorGoogle(error, consulta.propiedadId);
      }
    },
  };
}
