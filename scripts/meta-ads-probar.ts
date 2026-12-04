// Prueba de solo lectura contra Meta Ads real: no escribe en la base de datos.
// Requiere META_SYSTEM_USER_TOKEN en el entorno. Uso:
//   npm run meta-ads:probar [-- --cuenta <id> [--anuncios | --diario]]
// --anuncios: sonda de datos POR ANUNCIO (T-91): insights level=ad de los últimos 28 días y la
// creatividad (miniatura) de los anuncios. Solo imprime; no guarda nada.
// --diario: sonda del diario POR ANUNCIO (T-99): insights level=ad con time_increment=1 de la
// ventana móvil de 120 días hasta ayer, en tramos de 7 días. Imprime filas y páginas por tramo.
import { loadEnvConfig } from "@next/env";
import { DIAS_HISTORICO_ANUNCIOS } from "@/lib/contracts";
import {
  crearFuenteMetaAds,
  DIAS_POR_TRAMO_ANUNCIOS,
  partirRango,
  VERSION_GRAPH_API,
} from "@/lib/sources/meta-ads";

// Tooling de CLI: carga .env.local como Next (tsx no lo hace solo). No imprime valores.
loadEnvConfig(process.cwd());

const MS_DIA = 86_400_000;
const iso = (d: Date) => d.toISOString().slice(0, 10);

async function main() {
  const argumentos = process.argv.slice(2);
  const i = argumentos.indexOf("--cuenta");
  const cuentaId = i >= 0 ? argumentos[i + 1] : undefined;
  if (i >= 0 && (!cuentaId || cuentaId.startsWith("--"))) {
    throw new Error("Falta el valor de --cuenta. Uso: npm run meta-ads:probar -- --cuenta <id>");
  }

  // Se lee directo del entorno: env() exigiría también las variables de la base de datos.
  const token = process.env.META_SYSTEM_USER_TOKEN;
  if (!token) throw new Error("Falta META_SYSTEM_USER_TOKEN en el entorno (.env.local).");
  const fuente = crearFuenteMetaAds(token);

  console.log("Cuentas publicitarias accesibles:");
  const cuentas = await fuente.listarCuentas();
  if (cuentas.length === 0) {
    console.log("  (ninguna: asigna cuentas al usuario del sistema en el Business Manager)");
  }
  for (const c of cuentas) {
    console.log(`  ${c.id}  ${c.nombre}  ${c.moneda}  [${c.negocio ?? "sin negocio"}]`);
  }

  if (!cuentaId) return;
  if (argumentos.includes("--anuncios")) {
    await probarAnuncios(token, cuentaId);
    return;
  }

  if (argumentos.includes("--diario")) {
    await probarDiario(token, cuentaId);
    return;
  }

  const hoy = new Date();
  const desde = iso(new Date(hoy.getTime() - 7 * MS_DIA));
  const hasta = iso(hoy);
  const snapshot = await fuente.obtenerDiario({
    cuentaId,
    desde,
    hasta,
    rangosAlcance: [],
    rangosAlcanceCampanas: [{ desde, hasta }],
  });
  const suma = (
    campo: "gasto" | "impresiones" | "clicsEnlace" | "compras" | "valorCompras" | "leads",
  ) => snapshot.filas.reduce((total, f) => total + f[campo], 0);
  console.log(`\nCuenta ${cuentaId} (${snapshot.desde} a ${snapshot.hasta})`);
  console.log(`  Filas: ${snapshot.filas.length}`);
  console.log(`  Gasto: ${suma("gasto").toFixed(2)} ${snapshot.moneda}`);
  console.log(`  Impresiones: ${suma("impresiones")}`);
  console.log(`  Alcance (rango): ${snapshot.alcancePorRango[0]?.alcance ?? 0}`);
  console.log(`  Clics en enlace: ${suma("clicsEnlace")}`);
  console.log(`  Compras: ${suma("compras")} (valor ${suma("valorCompras").toFixed(2)})`);
  console.log(`  Leads: ${suma("leads")}`);
  console.log(`  Zona horaria: ${snapshot.zonaHoraria}`);

  console.log(`\nCampañas (${snapshot.campanas.length}):`);
  for (const c of snapshot.campanas) {
    const p = c.presupuesto;
    const presupuesto =
      p.tipo === "conjuntos"
        ? "presupuesto en los conjuntos"
        : `${p.tipo} ${p.importe.toFixed(2)} ${snapshot.moneda}`;
    const propias = snapshot.filas.filter((f) => f.campanaId === c.campanaId);
    const resultados = propias.reduce((t, f) => t + f.resultados, 0);
    const indicador = propias.find((f) => f.tipoResultado)?.tipoResultado ?? "(sin indicador)";
    const alcance = snapshot.alcancePorCampana.find((a) => a.campanaId === c.campanaId)?.alcance;
    console.log(
      `  ${c.campanaId}  ${c.nombre}  [${c.estado}]  ${presupuesto}  resultados: ${resultados} ${indicador}` +
        (alcance === undefined ? "" : `  alcance: ${alcance}`),
    );
  }
}

// ---------- Sonda por anuncio (T-91) ----------

const ORIGEN = "https://graph.facebook.com";
const MAX_PAGINAS = 50;

type Pagina<T> = { data?: T[]; paging?: { next?: string }; error?: { message?: string } };

/** GET con el token en la cabecera (nunca en la URL ni en la salida). */
async function pedirJson<T>(url: URL, token: string): Promise<T> {
  const respuesta = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    redirect: "error",
    signal: AbortSignal.timeout(30_000),
  });
  const cuerpo = (await respuesta.json()) as T & { error?: { message?: string } };
  if (!respuesta.ok || cuerpo.error) {
    throw new Error(
      `Meta respondió ${respuesta.status}: ${cuerpo.error?.message ?? "sin detalle"}`,
    );
  }
  return cuerpo;
}

/** Recorre la paginación; devuelve las filas y cuántas páginas hicieron falta. */
async function pedirPaginas<T>(url: URL, token: string): Promise<{ filas: T[]; paginas: number }> {
  const filas: T[] = [];
  let actual: URL | undefined = url;
  let paginas = 0;
  while (actual && paginas < MAX_PAGINAS) {
    const pagina: Pagina<T> = await pedirJson<Pagina<T>>(actual, token);
    paginas++;
    filas.push(...(pagina.data ?? []));
    const siguiente = pagina.paging?.next;
    actual = undefined;
    if (siguiente) {
      const proxima = new URL(siguiente);
      if (proxima.origin !== ORIGEN) throw new Error("Paginación con origen inesperado.");
      proxima.searchParams.delete("access_token");
      actual = proxima;
    }
  }
  return { filas, paginas: actual ? -paginas : paginas };
}

const CAMPOS_AD =
  "ad_id,ad_name,adset_name,campaign_id,spend,impressions,reach,inline_link_clicks,clicks,actions,action_values,results";

type FilaAd = Record<string, unknown> & { ad_id?: string; ad_name?: string };
type DatosAd = {
  id: string;
  name?: string;
  effective_status?: string;
  campaign_id?: string;
  creative?: { thumbnail_url?: string };
};

/** URL acortada para no volcar firmas largas: host + inicio de la ruta. */
function acortar(url: string | undefined): string {
  if (!url) return "(sin miniatura)";
  try {
    const u = new URL(url);
    return `${u.host}${u.pathname.slice(0, 40)}… (${url.length} caracteres)`;
  } catch {
    return "(URL no válida)";
  }
}

/** Diario por anuncio de la ventana móvil, en tramos de 7 días: filas y páginas de cada tramo. */
async function probarDiario(token: string, cuentaId: string) {
  const ayer = new Date(Date.now() - MS_DIA);
  const desde = iso(new Date(ayer.getTime() - (DIAS_HISTORICO_ANUNCIOS - 1) * MS_DIA));
  const hasta = iso(ayer);
  console.log(`
Sonda del diario por anuncio · cuenta ${cuentaId} · ${desde} a ${hasta}`);
  let filas = 0;
  let paginas = 0;
  for (const t of partirRango(desde, hasta, DIAS_POR_TRAMO_ANUNCIOS)) {
    const url = new URL(`${ORIGEN}/${VERSION_GRAPH_API}/act_${cuentaId}/insights`);
    url.searchParams.set("level", "ad");
    url.searchParams.set("time_increment", "1");
    url.searchParams.set("fields", CAMPOS_AD);
    url.searchParams.set("time_range", JSON.stringify({ since: t.desde, until: t.hasta }));
    url.searchParams.set("limit", "500");
    const r = await pedirPaginas<FilaAd>(url, token);
    filas += r.filas.length;
    paginas += Math.abs(r.paginas);
    console.log(
      `  ${t.desde} a ${t.hasta}: ${r.filas.length} filas en ${Math.abs(r.paginas)} página(s)` +
        (r.paginas < 0 ? `  ⚠ se alcanzó el máximo de ${MAX_PAGINAS} páginas` : ""),
    );
  }
  console.log(`  Total: ${filas} filas (día × anuncio, con ceros) en ${paginas} página(s).`);
}

async function probarAnuncios(token: string, cuentaId: string) {
  const ayer = new Date(Date.now() - MS_DIA);
  const desde = iso(new Date(ayer.getTime() - 27 * MS_DIA));
  const hasta = iso(ayer);
  const base = `${ORIGEN}/${VERSION_GRAPH_API}`;

  const insights = new URL(`${base}/act_${cuentaId}/insights`);
  insights.searchParams.set("level", "ad");
  insights.searchParams.set("fields", CAMPOS_AD);
  insights.searchParams.set("time_range", JSON.stringify({ since: desde, until: hasta }));
  insights.searchParams.set("limit", "500");

  const inicio = Date.now();
  const { filas, paginas } = await pedirPaginas<FilaAd>(insights, token);
  const ms = Date.now() - inicio;
  console.log(`
Sonda por anuncio · cuenta ${cuentaId} · ${desde} a ${hasta}`);
  console.log(
    `  Insights level=ad: ${filas.length} filas en ${Math.abs(paginas)} página(s), ${ms} ms` +
      (paginas < 0 ? `  ⚠ se alcanzó el máximo de ${MAX_PAGINAS} páginas` : ""),
  );
  const ids = [...new Set(filas.map((f) => f.ad_id).filter((x): x is string => !!x))];
  console.log(
    `  Anuncios distintos: ${ids.length} (filas repetidas: ${filas.length - ids.length})`,
  );

  // Presencia de campos: cuántas filas traen cada uno.
  console.log("  Campos presentes (filas que lo traen):");
  for (const campo of CAMPOS_AD.split(",")) {
    const n = filas.filter((f) => f[campo] !== undefined).length;
    console.log(`    ${campo.padEnd(20)} ${n}/${filas.length}`);
  }

  if (ids.length === 0) return;
  // `?ids=` está obsoleto desde v26.0. Se prueba /act_X/ads filtrado por id con varias formas
  // de incluir archivados y eliminados (para elegir la de la fuente). Si ninguna sirve:
  // GET /{ad_id} uno a uno (solo los 5 primeros en la sonda).
  const CAMPOS_DATOS = "id,name,effective_status,campaign_id,creative{thumbnail_url}";
  const lote = ids.slice(0, 50);
  const datos: Record<string, DatosAd> = {};
  const TODOS = [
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
  const porId = { field: "id", operator: "IN", value: lote };
  const variantes: { nombre: string; filtering: unknown[] }[] = [
    {
      nombre: "A1 filtering id + effective_status (todos)",
      filtering: [porId, { field: "effective_status", operator: "IN", value: TODOS }],
    },
    {
      nombre: "A2 filtering id + effective_status (sin DELETED)",
      filtering: [
        porId,
        { field: "effective_status", operator: "IN", value: TODOS.filter((e) => e !== "DELETED") },
      ],
    },
    { nombre: "A3 filtering solo id (sin archivados)", filtering: [porId] },
  ];
  let algunaOk = false;
  for (const v of variantes) {
    try {
      const urlAds = new URL(`${base}/act_${cuentaId}/ads`);
      urlAds.searchParams.set("fields", CAMPOS_DATOS);
      urlAds.searchParams.set("filtering", JSON.stringify(v.filtering));
      urlAds.searchParams.set("limit", "100");
      const r = await pedirPaginas<DatosAd>(urlAds, token);
      console.log(`  ${v.nombre}: OK, ${r.filas.length}/${lote.length} devueltos`);
      if (!algunaOk) for (const d of r.filas) datos[d.id] = d;
      algunaOk = true;
    } catch (error) {
      console.log(`  ${v.nombre}: falla → ${(error as Error).message}`);
    }
  }
  if (!algunaOk) {
    for (const id of lote.slice(0, 5)) {
      try {
        const url = new URL(`${base}/${id}`);
        url.searchParams.set("fields", CAMPOS_DATOS);
        datos[id] = await pedirJson<DatosAd>(url, token);
      } catch (e) {
        console.log(`  Opción B (/{ad_id}) ${id}: falla → ${(e as Error).message}`);
      }
    }
    console.log(`  Opción B (/{ad_id} uno a uno): ${Object.keys(datos).length}/5 devueltos`);
  }
  const conMiniatura = Object.values(datos).filter((d) => d.creative?.thumbnail_url).length;
  console.log(`  Con miniatura: ${conMiniatura}/${Object.keys(datos).length}`);

  // Miniatura GRANDE (vista ampliada al pasar el cursor): ¿acepta Meta thumbnail_width/height
  // como parámetros del campo y devuelve de verdad una imagen mayor?
  const tamano = (url: string | undefined) => {
    if (!url) return "(sin miniatura)";
    const marca = url.match(/[ps](\d{2,4})x(\d{2,4})/);
    return marca ? `marca de tamaño ${marca[1]}x${marca[2]}` : "sin marca de tamaño en la URL";
  };
  const muestra = Object.keys(datos).slice(0, 3);
  for (const variante of [
    "creative{thumbnail_url}",
    "creative.thumbnail_width(600).thumbnail_height(600){thumbnail_url}",
  ]) {
    try {
      const urlAds = new URL(`${base}/act_${cuentaId}/ads`);
      urlAds.searchParams.set("fields", `id,${variante}`);
      urlAds.searchParams.set(
        "filtering",
        JSON.stringify([{ field: "id", operator: "IN", value: muestra }]),
      );
      const r = await pedirPaginas<DatosAd>(urlAds, token);
      console.log(`  Miniatura con "${variante}":`);
      for (const d of r.filas) {
        let bytes = "?";
        try {
          const img = await fetch(d.creative?.thumbnail_url ?? "", {
            signal: AbortSignal.timeout(15_000),
          });
          bytes = `${(await img.arrayBuffer()).byteLength} bytes`;
        } catch {
          bytes = "no se pudo descargar";
        }
        console.log(`    ${d.id}: ${tamano(d.creative?.thumbnail_url)} · ${bytes}`);
      }
    } catch (error) {
      console.log(`  Miniatura con "${variante}": falla → ${(error as Error).message}`);
    }
  }

  // Enlace a la publicación (para abrirla en otra pestaña): ¿qué campos da Meta y cuántos
  // anuncios los traen? Solo se imprime el host y el inicio de la ruta.
  type Enlaces = {
    id: string;
    preview_shareable_link?: string;
    creative?: {
      effective_object_story_id?: string;
      object_story_id?: string;
      instagram_permalink_url?: string;
      effective_instagram_media_id?: string;
    };
  };
  try {
    const urlEnl = new URL(`${base}/act_${cuentaId}/ads`);
    urlEnl.searchParams.set(
      "fields",
      "id,preview_shareable_link,creative{effective_object_story_id,object_story_id,instagram_permalink_url,effective_instagram_media_id}",
    );
    urlEnl.searchParams.set(
      "filtering",
      JSON.stringify([
        { field: "id", operator: "IN", value: Object.keys(datos).slice(0, 50) },
        {
          field: "effective_status",
          operator: "IN",
          value: ["ACTIVE", "PAUSED", "ADSET_PAUSED", "CAMPAIGN_PAUSED", "ARCHIVED"],
        },
      ]),
    );
    const r = await pedirPaginas<Enlaces>(urlEnl, token);
    const cuenta = (f: (e: Enlaces) => unknown) => r.filas.filter((e) => Boolean(f(e))).length;
    console.log(`  Enlaces a la publicación (${r.filas.length} anuncios):`);
    console.log(`    preview_shareable_link        ${cuenta((e) => e.preview_shareable_link)}`);
    console.log(
      `    effective_object_story_id     ${cuenta((e) => e.creative?.effective_object_story_id)}`,
    );
    console.log(`    object_story_id               ${cuenta((e) => e.creative?.object_story_id)}`);
    console.log(
      `    instagram_permalink_url       ${cuenta((e) => e.creative?.instagram_permalink_url)}`,
    );
    console.log(
      `    effective_instagram_media_id  ${cuenta((e) => e.creative?.effective_instagram_media_id)}`,
    );
    for (const e of r.filas.slice(0, 3)) {
      const host = (u?: string) => {
        if (!u) return "—";
        try {
          const x = new URL(u);
          return `${x.host}${x.pathname.slice(0, 20)}…`;
        } catch {
          return "(no es URL)";
        }
      };
      console.log(
        `    ${e.id}: preview ${host(e.preview_shareable_link)} · story ${e.creative?.effective_object_story_id ? "sí" : "—"} · ig ${host(e.creative?.instagram_permalink_url)}`,
      );
    }
  } catch (error) {
    console.log(`  Enlaces a la publicación: falla → ${(error as Error).message}`);
  }
  const estados = new Map<string, number>();
  for (const d of Object.values(datos)) {
    const e = d.effective_status ?? "(sin estado)";
    estados.set(e, (estados.get(e) ?? 0) + 1);
  }
  console.log(`  Estados: ${[...estados].map(([e, n]) => `${e}=${n}`).join(", ")}`);

  console.log("  Ejemplos:");
  for (const f of filas.slice(0, 3)) {
    const d = f.ad_id ? datos[f.ad_id] : undefined;
    const resultados = Array.isArray(f.results) ? JSON.stringify(f.results).slice(0, 120) : "—";
    console.log(
      `    ${f.ad_id}  "${f.ad_name}"  conjunto: "${String(f.adset_name ?? "—")}"  campaña: ${String(f.campaign_id ?? "—")}`,
    );
    console.log(
      `      gasto ${String(f.spend ?? "—")} · impresiones ${String(f.impressions ?? "—")} · alcance ${String(f.reach ?? "—")} · clics enlace ${String(f.inline_link_clicks ?? "—")}`,
    );
    console.log(`      resultados: ${resultados}`);
    console.log(
      `      estado: ${d?.effective_status ?? "—"} · miniatura: ${acortar(d?.creative?.thumbnail_url)}`,
    );
  }
}

main().catch((error) => {
  console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
