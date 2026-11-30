import { PRESET_POR_DEFECTO, PresetPeriodo, type SeleccionPeriodo } from "@/lib/contracts";

/** Etiquetas del filtro de periodo, en el orden en que se ofrecen. */
export const OPCIONES_PERIODO: readonly { preset: PresetPeriodo; etiqueta: string }[] = [
  { preset: "7d", etiqueta: "Últimos 7 días" },
  { preset: "28d", etiqueta: "Últimos 28 días" },
  { preset: "90d", etiqueta: "Últimos 90 días" },
  { preset: "este_mes", etiqueta: "Este mes" },
  { preset: "mes_pasado", etiqueta: "Mes pasado" },
];

export const PARAMETRO_PERIODO = "periodo";
export const PARAMETRO_DESDE = "desde";
export const PARAMETRO_HASTA = "hasta";

type ValorParametro = string | string[] | undefined | null;
const primero = (v: ValorParametro): string | undefined =>
  Array.isArray(v) ? v[0] : (v ?? undefined);

/** true si es YYYY-MM-DD y una fecha real del calendario (rechaza 2026-02-30). */
export function esFechaIso(valor: string | undefined | null): valor is string {
  if (!valor || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const d = new Date(`${valor}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === valor;
}

/** Valida el valor crudo de `?periodo=`; cualquier cosa inválida cae en el preset por defecto. */
export function leerPreset(valor: ValorParametro): PresetPeriodo {
  const r = PresetPeriodo.safeParse(primero(valor));
  return r.success ? r.data : PRESET_POR_DEFECTO;
}

/**
 * Selección del filtro a partir de los parámetros de la URL. Si `desde` y `hasta` son fechas
 * ISO reales, es personalizada y gana sobre `periodo`; si no, el preset de `?periodo=` y, si
 * tampoco es válido, el por defecto. No ordena ni recorta: eso lo normaliza el servidor.
 */
export function leerSeleccion(parametros: {
  [clave: string]: string | string[] | undefined;
}): SeleccionPeriodo {
  const desde = primero(parametros[PARAMETRO_DESDE]);
  const hasta = primero(parametros[PARAMETRO_HASTA]);
  if (esFechaIso(desde) && esFechaIso(hasta)) return { tipo: "personalizado", desde, hasta };
  return { tipo: "preset", preset: leerPreset(parametros[PARAMETRO_PERIODO]) };
}

/**
 * Pone la selección en la URL, conservando el resto de parámetros y el hash:
 * personalizado → `?desde=&hasta=` (sin `periodo`); preset → `?periodo=` (omitido si es el
 * por defecto) y sin `desde`/`hasta`.
 */
export function conSeleccion(href: string, seleccion: SeleccionPeriodo): string {
  const hashAt = href.indexOf("#");
  const hash = hashAt === -1 ? "" : href.slice(hashAt);
  const sinHash = hashAt === -1 ? href : href.slice(0, hashAt);
  const [ruta = "", consulta = ""] = sinHash.split("?");
  const params = new URLSearchParams(consulta);
  params.delete(PARAMETRO_DESDE);
  params.delete(PARAMETRO_HASTA);
  params.delete(PARAMETRO_PERIODO);
  if (seleccion.tipo === "personalizado") {
    params.set(PARAMETRO_DESDE, seleccion.desde);
    params.set(PARAMETRO_HASTA, seleccion.hasta);
  } else if (seleccion.preset !== PRESET_POR_DEFECTO) {
    params.set(PARAMETRO_PERIODO, seleccion.preset);
  }
  const texto = params.toString();
  return `${ruta}${texto ? `?${texto}` : ""}${hash}`;
}

/** Selección por defecto (preset 28d). */
export const SELECCION_POR_DEFECTO: SeleccionPeriodo = {
  tipo: "preset",
  preset: PRESET_POR_DEFECTO,
};

/** Ordena y recorta un rango a los límites; nunca produce un rango inválido. */
export function normalizarRango(
  desde: string,
  hasta: string,
  limites?: { minimo: string; maximo: string },
): { desde: string; hasta: string } {
  let [a, b] = desde <= hasta ? [desde, hasta] : [hasta, desde];
  if (limites) {
    const acotar = (f: string) =>
      f < limites.minimo ? limites.minimo : f > limites.maximo ? limites.maximo : f;
    a = acotar(a);
    b = acotar(b);
  }
  return { desde: a, hasta: b };
}
