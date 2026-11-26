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
  Ga4Snapshot,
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
  const e = error as { code?: number | string; message?: string } | undefined;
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
    previa.tiempoInteraccionSeg += f.tiempoInteraccionSeg;
  }
  return [...mapa.values()];
}

export function crearFuenteGa4(): FuenteGa4 {
  // Los clientes se crean al primer uso: no se toca Google al importar el módulo.
  let datos: BetaAnalyticsDataClient | undefined;
  let admin: AnalyticsAdminServiceClient | undefined;
  const clienteDatos = () =>
    (datos ??= new BetaAnalyticsDataClient({ authClient: crearAuthClientGoogle() }));
  const clienteAdmin = () =>
    (admin ??= new AnalyticsAdminServiceClient({ authClient: crearAuthClientGoogle() }));

  return {
    async listarPropiedades() {
      try {
        const resultado: Ga4Propiedad[] = [];
        for await (const cuenta of clienteAdmin().listAccountSummariesAsync({})) {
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

        // Datos externos = datos: se validan en el borde antes de entregarlos.
        return Ga4Snapshot.parse({
          propiedadId: consulta.propiedadId,
          moneda,
          zonaHoraria,
          desde: consulta.desde,
          hasta: consulta.hasta,
          filas: agruparDuplicadas(filas),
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
